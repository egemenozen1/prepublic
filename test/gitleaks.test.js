import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runGitleaks } from '../src/gitleaks.js';
import { scanRepository } from '../src/scan.js';
import { renderHtml } from '../src/report/html.js';
import { setupExamples } from './helpers.js';

// A stand-in for the gitleaks binary that follows its CLI contract:
// `version`, and `git ... --report-path <file> <repo>` writing a JSON array.
const FAKE = `
const fs = require('fs');
const args = process.argv.slice(2);
if (args[0] === 'version') { console.log('8.99.0'); process.exit(0); }
if (process.env.FAKE_GITLEAKS_FAIL) { console.error('boom'); process.exit(3); }
const out = args[args.indexOf('--report-path') + 1];
if (!args.includes('--redact')) { console.error('expected --redact'); process.exit(4); }
fs.writeFileSync(out, JSON.stringify([
  { RuleID: 'generic-api-key', Description: 'Detected a Generic API Key', File: 'src/config.js', StartLine: 3, Commit: 'abcdef1234567890', Secret: process.env.FAKE_SECRET, Match: 'key=' + process.env.FAKE_SECRET, Email: 'leak@example.com', Author: 'Leaky', Entropy: 4.2 },
  { RuleID: 'custom-internal-token', Description: 'Internal token', File: 'old/creds.txt', StartLine: 1, Commit: '1234567abcdef', Secret: process.env.FAKE_SECRET, Match: process.env.FAKE_SECRET, Entropy: 3.9 }
]));
`;

function fakeBin(t) {
  const dir = mkdtempSync(join(tmpdir(), 'prepublic-fakegl-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'gitleaks.cjs');
  writeFileSync(file, FAKE);
  return [process.execPath, file];
}

const SECRET = 'ZZtopSecretValue9988776655';

test('reports "not installed" without failing when gitleaks is missing', async () => {
  const { status, results } = await runGitleaks(process.cwd(), { command: ['prepublic-no-such-gitleaks-binary'] });
  assert.equal(status.available, false);
  assert.equal(status.error, 'not installed');
  assert.deepEqual(results, []);
});

test('maps results, drops Secret/Match/Email fields and cleans up its temp report', async (t) => {
  process.env.FAKE_SECRET = SECRET;
  t.after(() => { delete process.env.FAKE_SECRET; });
  const before = readdirSync(tmpdir()).filter((n) => n.startsWith('prepublic-gl-')).length;
  const { status, results } = await runGitleaks(process.cwd(), { command: fakeBin(t) });
  assert.equal(status.ran, true);
  assert.equal(status.version, '8.99.0');
  assert.equal(results.length, 2);
  assert.ok(!JSON.stringify(results).includes(SECRET));
  assert.ok(!JSON.stringify(results).includes('leak@example.com'));
  assert.equal(results[0].commit, 'abcdef1');
  assert.equal(readdirSync(tmpdir()).filter((n) => n.startsWith('prepublic-gl-')).length, before);
});

test('scan merges gitleaks results: overlaps confirm built-in findings, new ones are added', async (t) => {
  process.env.FAKE_SECRET = SECRET;
  t.after(() => { delete process.env.FAKE_SECRET; });
  const { repos } = setupExamples(t);
  const r = await scanRepository(repos['leaky-service'], { gitleaks: 'auto', gitleaksCommand: fakeBin(t) });
  assert.equal(r.coverage.gitleaks.ran, true);
  const added = r.findings.filter((f) => f.source === 'gitleaks');
  assert.equal(added.length, 1);
  assert.equal(added[0].ruleId, 'gitleaks/custom-internal-token');
  assert.equal(added[0].category, 'history'); // file not tracked anymore
  assert.ok(r.findings.some((f) => f.confirmedBy === 'gitleaks'));
  assert.equal(r.checklist.find((c) => c.id === 'gitleaks').status, 'fail');
  assert.ok(!renderHtml(r).includes(SECRET));
});

test('--gitleaks require fails loudly when gitleaks cannot run', async (t) => {
  process.env.FAKE_GITLEAKS_FAIL = '1';
  t.after(() => { delete process.env.FAKE_GITLEAKS_FAIL; });
  const { repos } = setupExamples(t);
  await assert.rejects(() => scanRepository(repos['release-ready'], { gitleaks: 'require', gitleaksCommand: fakeBin(t) }), /Gitleaks is required/);
});
