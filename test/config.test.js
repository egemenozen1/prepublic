import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globToRegExp, makePathFilter } from '../src/config.js';
import { classifySensitive, classifyJunk } from '../src/rules/files.js';

test('glob matching follows gitignore-style semantics', () => {
  const m = (g, p) => globToRegExp(g).test(p);
  assert.ok(m('*.log', 'a/b/c.log'));
  assert.ok(m('docs/**', 'docs/a/b.md'));
  assert.ok(m('test/fixtures/', 'test/fixtures/x.json'));
  assert.ok(m('**/secrets.json', 'a/secrets.json'));
  assert.ok(m('/root.txt', 'root.txt'));
  assert.ok(!m('/root.txt', 'a/root.txt'));
  assert.ok(!m('docs/*.md', 'docs/a/b.md'));
  assert.ok(makePathFilter(['vendor/**', '*.min.js'])('vendor/x/y.js'));
});

test('sensitive and junk file classification', () => {
  const s = (p) => classifySensitive(p)?.id ?? null;
  assert.equal(s('.env'), 'env-file');
  assert.equal(s('config/.env.production'), 'env-file');
  assert.equal(s('.env.example'), null);
  assert.equal(s('.env.sample'), null);
  assert.equal(s('keys/id_ed25519'), 'private-key-file');
  assert.equal(s('keys/id_ed25519.pub'), null);
  assert.equal(s('certs/server.pem'), 'private-key-file');
  assert.equal(s('infra/terraform.tfstate'), 'infra-state');
  assert.equal(s('captures/login.har'), 'http-archive');
  assert.equal(s('service-account-prod.json'), 'cloud-credentials');
  assert.equal(s('.bash_history'), 'shell-history');
  assert.equal(s('src/index.js'), null);
  const j = (p) => classifyJunk(p)?.id ?? null;
  assert.equal(j('a/.DS_Store'), 'os-metadata');
  assert.equal(j('node_modules/x/index.js'), 'dependency-dir');
  assert.equal(j('pkg/__pycache__/m.cpython-312.pyc'), 'build-artifacts');
  assert.equal(j('logs/app.log'), 'log-files');
  assert.equal(j('README.md'), null);
});
