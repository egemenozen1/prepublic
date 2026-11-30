import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from '../src/cli.js';
import { VERSION } from '../src/version.js';
import { setupExamples } from './helpers.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BIN = join(ROOT, 'bin', 'prepublic.js');
const run = (args, opts = {}) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1', CI: '1' }, ...opts });

test('version matches package.json', () => {
  assert.equal(VERSION, JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version);
  assert.equal(run(['--version']).stdout.trim(), VERSION);
});

test('argument parsing', () => {
  assert.equal(parseArgs(['-o', 'r.md']).format, 'md');
  assert.equal(parseArgs(['--out', 'r.json']).format, 'json');
  assert.equal(parseArgs(['repo']).path, 'repo');
  assert.equal(parseArgs(['--stdout']).format, 'json');
  assert.throws(() => parseArgs(['--format', 'pdf']), /--format/);
  assert.throws(() => parseArgs(['--fail-on', 'severe']), /--fail-on/);
  assert.throws(() => parseArgs(['--stdout', '--format', 'html']), /stdout/);
  assert.throws(() => parseArgs(['--bogus']), /Unknown option/);
});

test('writes html, md and json reports and prints a summary', async (t) => {
  const { repos } = setupExamples(t);
  const out = mkdtempSync(join(tmpdir(), 'prepublic-cli-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  for (const ext of ['html', 'md', 'json']) {
    const file = join(out, `report.${ext}`);
    const res = run([repos['leaky-service'], '--gitleaks', 'off', '--out', file]);
    assert.equal(res.status, 0, res.stderr);
    assert.ok(existsSync(file));
    assert.match(res.stdout, /NOT READY TO PUBLISH/);
    assert.match(res.stdout, /Report /);
  }
  assert.equal(JSON.parse(readFileSync(join(out, 'report.json'), 'utf8')).schema, 'prepublic/report@1');
});

test('--fail-on sets the exit code for CI', async (t) => {
  const { repos } = setupExamples(t);
  const leaky = run([repos['leaky-service'], '--gitleaks', 'off', '--stdout', '--fail-on', 'high']);
  assert.equal(leaky.status, 1);
  assert.equal(JSON.parse(leaky.stdout).verdict.level, 'blocked');
  const clean = run([repos['release-ready'], '--gitleaks', 'off', '--stdout', '--format', 'md', '--fail-on', 'low']);
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /No blockers detected/);
});

test('--demo scans a generated synthetic repository and leaves nothing behind', () => {
  const before = readdirSync(tmpdir()).filter((n) => n.startsWith('prepublic-demo-')).length;
  const res = run(['--demo', 'almost-ready', '--stdout', '--gitleaks', 'off']);
  assert.equal(res.status, 0, res.stderr);
  const r = JSON.parse(res.stdout);
  assert.equal(r.repo.name, 'almost-ready');
  assert.equal(r.verdict.level, 'review');
  assert.equal(readdirSync(tmpdir()).filter((n) => n.startsWith('prepublic-demo-')).length, before);
  assert.equal(parseArgs(['--demo']).demo, 'leaky-service');
  assert.throws(() => parseArgs(['--demo', 'some/path']), /do not pass a path/);
});

test('usage and repository errors exit with code 2', () => {
  assert.equal(run(['--format', 'pdf']).status, 2);
  const dir = mkdtempSync(join(tmpdir(), 'prepublic-nogit-'));
  try {
    const res = run([dir, '--stdout']);
    assert.equal(res.status, 2);
    assert.match(res.stderr, /Not a Git repository/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the examples script is runnable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prepublic-ex-'));
  try {
    const out = execFileSync(process.execPath, [join(ROOT, 'scripts', 'make-examples.mjs'), dir], { encoding: 'utf8' });
    assert.match(out, /created leaky-service/);
    assert.ok(existsSync(join(dir, 'release-ready', '.git')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
