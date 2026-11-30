import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync, appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { scanRepository } from '../src/scan.js';
import { setupExamples, snapshot, gitIn } from './helpers.js';

const opts = { gitleaks: 'off' };
const rules = (r) => r.findings.map((f) => f.ruleId);

test('leaky-service: blocked, with secrets, sensitive files and history exposure', async (t) => {
  const { repos } = setupExamples(t);
  const r = await scanRepository(repos['leaky-service'], opts);
  assert.equal(r.verdict.level, 'blocked');
  const got = rules(r);
  for (const id of [
    'secret/aws-access-key-id', 'secret/aws-secret-access-key', 'secret/stripe-secret-key', 'secret/slack-token', 'secret/google-api-key',
    'secret/connection-string-password', 'secret/private-key', 'file/env-file', 'file/private-key-file',
    'history-secret/github-token', 'history-secret/npm-token', 'history-file/app-secrets-config',
    'personal-path', 'internal-marker', 'internal-network', 'author-emails', 'junk/log-files', 'junk/os-metadata',
    'gitignore-gaps', 'license-missing', 'readme-thin', 'tests-missing',
  ]) assert.ok(got.includes(id), `expected ${id}; got ${got.join(', ')}`);

  // Secrets still present in files are linked to their history exposure instead of duplicated.
  const aws = r.findings.find((f) => f.ruleId === 'secret/aws-access-key-id');
  assert.equal(aws.inHistory, true);
  assert.ok(!got.includes('history-secret/aws-access-key-id'));

  const hist = r.findings.find((f) => f.ruleId === 'history-secret/npm-token');
  assert.equal(hist.category, 'history');
  assert.match(hist.locations[0].commit, /^[0-9a-f]{7}$/);

  const check = Object.fromEntries(r.checklist.map((c) => [c.id, c.status]));
  assert.equal(check.secrets, 'fail');
  assert.equal(check.history, 'fail');
  assert.equal(check.license, 'fail');
  assert.equal(check.gitleaks, 'skipped');
  assert.equal(check.rotate, 'manual');
  assert.ok(r.score < 20);
  assert.equal(r.coverage.history.commits, 4);
});

test('almost-ready: needs review for licensing and personal data, no blockers', async (t) => {
  const { repos } = setupExamples(t);
  const r = await scanRepository(repos['almost-ready'], opts);
  assert.equal(r.verdict.level, 'review');
  const got = rules(r);
  for (const id of ['license-placeholder', 'license-mismatch', 'personal-path', 'author-emails', 'readme-broken-links', 'security-policy-missing']) {
    assert.ok(got.includes(id), `expected ${id}`);
  }
  // Placeholder credentials in documentation are not reported as secrets.
  assert.ok(!got.some((id) => id.startsWith('secret/')));
  assert.equal(r.findings.filter((f) => f.severity === 'critical' || f.severity === 'high').length, 0);
});

test('release-ready: no blockers and every automated checklist item passes', async (t) => {
  const { repos } = setupExamples(t);
  const r = await scanRepository(repos['release-ready'], opts);
  assert.equal(r.verdict.level, 'clear');
  assert.equal(r.verdict.label, 'No blockers detected');
  assert.deepEqual(r.findings.filter((f) => f.severity !== 'info'), []);
  const auto = r.checklist.filter((c) => !['manual', 'skipped'].includes(c.status));
  assert.ok(auto.every((c) => c.status === 'pass'), JSON.stringify(auto));
  assert.equal(r.repo.license, 'MIT');
});

test('scanning is read-only: the repository and .git are byte-for-byte unchanged', async (t) => {
  const { repos } = setupExamples(t);
  const dir = repos['leaky-service'];
  appendFileSync(join(dir, 'README.md'), '\nlocal edit\n'); // dirty working tree: index would normally be refreshed
  writeFileSync(join(dir, 'untracked.env'), 'X=1\n');
  const before = snapshot(dir);
  await scanRepository(dir, opts);
  assert.deepEqual(snapshot(dir), before);
});

test('hostile repository config cannot run commands during a scan', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'prepublic-hostile-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  gitIn(dir, ['init', '-q']);
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  writeFileSync(join(dir, '.gitattributes'), '*.txt diff=evil\n');
  gitIn(dir, ['add', '-A']);
  gitIn(dir, ['commit', '-q', '--no-verify', '-m', 'one']);
  writeFileSync(join(dir, 'a.txt'), 'one\ntwo\n');
  gitIn(dir, ['commit', '-q', '--no-verify', '-am', 'two']);
  gitIn(dir, ['config', 'core.fsmonitor', 'echo pwned > fsmonitor-marker; false']);
  gitIn(dir, ['config', 'diff.evil.textconv', 'sh -c "echo pwned > textconv-marker; cat \\"$1\\"" --']);
  gitIn(dir, ['config', 'core.pager', 'echo pwned > pager-marker']);
  writeFileSync(join(dir, 'a.txt'), 'one\ntwo\nthree\n'); // make the tree dirty

  const r = await scanRepository(dir, opts);
  assert.ok(r.coverage.history.commitsScanned >= 2);
  for (const m of ['fsmonitor-marker', 'textconv-marker', 'pager-marker']) {
    assert.equal(existsSync(join(dir, m)), false, `${m} was created: a repository-configured command ran`);
  }
});

test('.prepublic.json suppresses paths and rules and is reported in limitations', async (t) => {
  const { repos } = setupExamples(t);
  const dir = repos['leaky-service'];
  writeFileSync(join(dir, '.prepublic.json'), JSON.stringify({ ignorePaths: ['deploy/**'], ignoreRules: ['junk/*', 'internal-network'] }));
  const r = await scanRepository(dir, opts);
  const got = rules(r);
  assert.ok(!got.includes('file/private-key-file'));
  assert.ok(!got.includes('secret/private-key'));
  assert.ok(!got.some((id) => id.startsWith('junk/')));
  assert.ok(!got.includes('internal-network'));
  assert.ok(r.suppressed.paths >= 2 && r.suppressed.rules >= 1);
  assert.ok(r.limitations.some((l) => l.includes('.prepublic.json')));
});

test('a prepublic:allow comment skips every line-level check for that line', async (t) => {
  const { repos } = setupExamples(t);
  const dir = repos['release-ready'];
  writeFileSync(join(dir, 'notes.md'), 'Build output lives in /home/casey/build/out <!-- prepublic:allow -->\n');
  gitIn(dir, ['add', 'notes.md']);
  const r = await scanRepository(dir, opts);
  assert.ok(!rules(r).includes('personal-path'));
  assert.equal(r.suppressed.lines, 1);
  assert.ok(r.limitations.some((l) => l.includes('prepublic:allow')));
});

test('--no-history skips history and says so', async (t) => {
  const { repos } = setupExamples(t);
  const r = await scanRepository(repos['leaky-service'], { ...opts, history: false });
  assert.ok(!rules(r).some((id) => id.startsWith('history')));
  assert.equal(r.checklist.find((c) => c.id === 'history').status, 'skipped');
});

test('history scan honours the byte budget and reports truncation', async (t) => {
  const { repos } = setupExamples(t);
  const r = await scanRepository(repos['leaky-service'], { ...opts, maxHistoryBytes: 200 });
  assert.equal(r.coverage.history.truncated, true);
  assert.ok(r.limitations.some((l) => l.includes('History scan stopped')));
});

test('a directory that is not a Git repository gives a clear error', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'prepublic-nogit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await assert.rejects(() => scanRepository(dir, opts), /Not a Git repository/);
});

test('an empty repository (no commits) is handled', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'prepublic-empty-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  gitIn(dir, ['init', '-q']);
  const r = await scanRepository(dir, opts);
  assert.equal(r.repo.head, null);
  assert.ok(rules(r).includes('readme-missing'));
  assert.equal(r.checklist.find((c) => c.id === 'history').status, 'skipped');
});
