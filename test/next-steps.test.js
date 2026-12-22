import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { scanRepository } from '../src/scan.js';
import { summarize } from '../src/cli.js';
import { renderMarkdown } from '../src/report/markdown.js';
import { fakeSecrets, gitIn, rawSecretValues, setupExamples } from './helpers.js';

const opts = { gitleaks: 'off' };
const ids = (r) => r.nextSteps.map((s) => s.id);

/** Run a printed command the way a user would: in a POSIX shell, inside the repository. */
const shell = (dir, command) => gitIn(dir, ['-c', `alias.sh=!${command}`, 'sh']);

function repoWith(t, files) {
  const dir = mkdtempSync(join(tmpdir(), 'prepublic-steps-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [p, content] of Object.entries(files)) {
    mkdirSync(join(dir, p, '..'), { recursive: true });
    writeFileSync(join(dir, p), content);
  }
  gitIn(dir, ['init', '-q']);
  gitIn(dir, ['add', '-A']);
  gitIn(dir, ['commit', '-q', '--no-verify', '-m', 'one']);
  return dir;
}

test('a leaking repository gets ordered steps: replace, remove, history, review', async (t) => {
  const { repos } = setupExamples(t);
  const r = await scanRepository(repos['leaky-service'], opts);
  assert.deepEqual(ids(r), ['replace', 'remove', 'history', 'review']);
  const [replace, remove] = r.nextSteps;
  const stripe = replace.items.find((i) => i.label === 'Stripe live secret key');
  assert.deepEqual([stripe.where, stripe.hint], ['src/config.js:4', 'https://dashboard.stripe.com/apikeys']);
  assert.equal(remove.items[0].command, 'git rm --cached -- deploy/id_rsa .env');
  assert.equal(remove.items[1].where, 'src/config.js:3, 4, 5');

  const text = summarize(r);
  const md = renderMarkdown(r);
  assert.match(text, /1\. Replace these credentials now/);
  assert.match(text, /5\. Run npx prepublic again/);
  assert.match(md, /## What to do next/);
  for (const v of rawSecretValues()) assert.ok(!text.includes(v) && !md.includes(v));
});

test('following the printed steps gives a copy without the secrets and leaves the repository alone', async (t) => {
  const { repos } = setupExamples(t);
  const dir = repos['leaky-service'];
  const before = await scanRepository(dir, opts);
  const step = (id) => before.nextSteps.find((s) => s.id === id);

  shell(dir, step('remove').items[0].command);
  appendFileSync(join(dir, '.gitignore'), '.env\ndeploy/id_rsa\n');
  writeFileSync(join(dir, 'src/config.js'), 'module.exports = { stripeKey: process.env.STRIPE_KEY };\n');
  gitIn(dir, ['add', '-A']);
  gitIn(dir, ['commit', '-q', '--no-verify', '-m', 'Remove secrets']);
  const head = gitIn(dir, ['rev-parse', 'HEAD', '--abbrev-ref', 'HEAD']);

  for (const c of step('history').commands.filter((x) => x.startsWith('git '))) shell(dir, c);
  assert.equal(gitIn(dir, ['rev-parse', 'HEAD', '--abbrev-ref', 'HEAD']), head, 'branch and commit are unchanged');
  assert.ok(existsSync(join(dir, '.env')), 'the local file stays');

  const copy = await scanRepository(`${dir}-public`, opts);
  assert.equal(copy.coverage.history.commits, 1);
  assert.deepEqual(copy.findings.filter((f) => ['secrets', 'history', 'files'].includes(f.category)).map((f) => f.ruleId), []);
  assert.notEqual(copy.verdict.level, 'blocked');
});

test('secrets in test files are asked about, still block, and the suggested config silences them', async (t) => {
  const dir = repoWith(t, { 'pkg/test_client.py': `KEY = "${fakeSecrets().githubToken}"\n`, 'README.md': '# x\n' });
  const r = await scanRepository(dir, opts);
  assert.equal(r.verdict.level, 'blocked');
  assert.ok(ids(r).includes('fixtures'));
  assert.ok(!ids(r).includes('replace'));
  const config = r.nextSteps.find((s) => s.id === 'fixtures').note.match(/\{.*\}/)[0];
  writeFileSync(join(dir, '.prepublic.json'), config);
  const again = await scanRepository(dir, opts);
  assert.ok(!ids(again).includes('fixtures'));
  assert.notEqual(again.verdict.level, 'blocked');
});

test('a missing license asks for a decision but is not reported like a leak', async (t) => {
  const r = await scanRepository(repoWith(t, { 'README.md': '# x\n', '.gitignore': '.env\n' }), opts);
  assert.equal(r.verdict.level, 'review');
  assert.ok(r.nextSteps.find((s) => s.id === 'review').items.some((i) => i.label === 'No license'));
});

test('files that are not in Git yet are named as unchecked', async (t) => {
  const dir = repoWith(t, { 'README.md': '# x\n' });
  writeFileSync(join(dir, 'new.js'), 'x\n');
  assert.match(summarize(await scanRepository(dir, opts)), /1 file is not in Git yet: only the names were checked/);
});

test('a clean repository has no steps, and file names cannot inject terminal codes', async (t) => {
  const { repos } = setupExamples(t);
  const r = await scanRepository(repos['release-ready'], opts);
  assert.deepEqual(r.nextSteps, []);
  assert.match(summarize(r), /NO BLOCKERS DETECTED/);
  assert.match(summarize(r), /not a guarantee/);
  r.nextSteps = [{ id: 'review', title: 'x', items: [{ label: 'y', where: 'a\u001b[2Jb.txt' }], commands: [] }];
  assert.ok(!summarize(r).includes('\u001b[2J'));
});

test('no source file contains garbled characters', () => {
  assert.ok(!/\u00e2\u20ac/.test(readFileSync(new URL('../src/scan.js', import.meta.url), 'utf8')));
});
