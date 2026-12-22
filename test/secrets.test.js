import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSecretsInLine, redactLine, maskValue, entropy, looksLikePlaceholder } from '../src/rules/secrets.js';
import { findPersonalPaths, maskPersonalPaths, isNoreplyEmail, maskEmail } from '../src/rules/personal.js';
import { fakeSecrets } from './helpers.js';

const s = fakeSecrets(7);
const ids = (line, path) => findSecretsInLine(line, { path }).map((h) => h.rule.id);

test('detects high-confidence token formats', () => {
  assert.deepEqual(ids(`key = "${s.awsKeyId}"`), ['aws-access-key-id']);
  assert.deepEqual(ids(`token: ${s.githubToken}`), ['github-token']);
  assert.deepEqual(ids(`STRIPE=${s.stripeLive}`), ['stripe-secret-key']);
  assert.deepEqual(ids(`SLACK=${s.slackToken}`), ['slack-token']);
  assert.deepEqual(ids(`maps: '${s.googleKey}'`), ['google-api-key']);
  assert.deepEqual(ids(`//registry.npmjs.org/:_authToken=${s.npmToken}`), ['npm-token']);
  assert.deepEqual(ids('-----BEGIN RSA PRIVATE KEY-----'), ['private-key']);
});

test('detects AWS secret key near its name, generic secrets and URLs with passwords', () => {
  assert.ok(ids(`aws_secret_access_key = ${s.awsSecret}`).includes('aws-secret-access-key'));
  assert.deepEqual(ids(`API_SECRET="${s.apiSecret}"`), ['generic-secret']);
  assert.deepEqual(ids(`DATABASE_URL=postgres://app:${s.dbPassword}@db.prod.internal:5432/app`), ['connection-string-password']);
});

test('ignores placeholders, references and low-entropy values', () => {
  assert.deepEqual(ids('aws_access_key_id = AKIAIOSFODNN7EXAMPLE'), []);
  assert.deepEqual(ids('password: "changeme"'), []);
  assert.deepEqual(ids('api_key = "your_api_key_here"'), []);
  assert.deepEqual(ids('secret = "${SECRET_FROM_ENV}"'), []);
  assert.deepEqual(ids('password = "aaaaaaaaaaaa"'), []);
  assert.deepEqual(ids('token_file = "credentials.json"'), []);
  assert.deepEqual(ids('postgres://user:password@localhost/db'), []);
  assert.deepEqual(ids(`const t = "${s.githubToken}"; // prepublic:allow`), []);
});

test('connection strings to local hosts are downgraded to low severity', () => {
  const [hit] = findSecretsInLine(`redis://cache:${s.dbPassword}@localhost:6379`);
  assert.equal(hit.rule.id, 'connection-string-password');
  assert.equal(hit.severity, 'low');
});

test('fixture paths lower confidence but still report', () => {
  const [hit] = findSecretsInLine(`t = "${s.githubToken}"`, { path: 'test/fixtures/a.js' });
  assert.equal(hit.confidence, 'medium');
});

test('redaction removes every secret from evidence and masks show no secret characters', () => {
  const line = `config = { gh: "${s.githubToken}", stripe: "${s.stripeLive}", password: "${s.apiSecret}" }`;
  const hits = findSecretsInLine(line);
  assert.equal(hits.length, 3);
  const red = redactLine(line, hits, 1000);
  for (const v of [s.githubToken, s.stripeLive, s.apiSecret]) {
    assert.ok(!red.includes(v), 'raw value leaked into evidence');
    assert.ok(!red.includes(v.slice(4, 14)), 'partial value leaked into evidence');
  }
  assert.match(red, /‹redacted:github-token›/);
  for (const h of hits) {
    const masked = maskValue(h.rule, h.value);
    assert.ok(!masked.includes(h.value.slice(h.rule.prefix || 0, (h.rule.prefix || 0) + 4)), `mask for ${h.rule.id} leaks characters`);
    assert.match(masked, /\(\d+ chars\)/);
  }
});

test('entropy and placeholder helpers', () => {
  assert.equal(entropy('aaaa'), 0);
  assert.ok(entropy(s.apiSecret) > 4);
  assert.ok(looksLikePlaceholder('xxxxxxxx'));
  assert.ok(!looksLikePlaceholder(s.apiSecret));
});

test('personal paths are found, masked and generic users ignored', () => {
  const line = 'log: C:\\Users\\jordan.doe\\proj and /Users/sam/dev/x and /home/alex/.ssh/ and /home/runner/work';
  const hits = findPersonalPaths(line);
  assert.deepEqual(hits.map((h) => h.user), ['jordan.doe', 'sam', 'alex']);
  const masked = maskPersonalPaths(line);
  assert.ok(!/jordan|sam\/|alex/.test(masked));
  assert.match(masked, /C:\\Users\\j•••\\proj/);
  assert.match(masked, /\/home\/runner\/work/);
  assert.deepEqual(findPersonalPaths('C:\\\\Users\\\\pat\\\\x').map((h) => h.user), ['pat']);
});

test('email helpers', () => {
  assert.ok(isNoreplyEmail('123+me@users.noreply.github.com'));
  assert.ok(isNoreplyEmail('49699333+dependabot[bot]@users.noreply.github.com'));
  assert.ok(!isNoreplyEmail('me@gmail.com'));
  assert.equal(maskEmail('jordan@example.com'), 'j•••@example.com');
});

test('a plain web address is not a hard-coded secret, an address with a token in it still is', () => {
  const hit = (line) => findSecretsInLine(line).map((h) => h.rule.id);
  assert.deepEqual(hit("tokenUrl: 'https://auth.example-corp.com/oauth/token'"), []);
  assert.deepEqual(hit("'api-key': 'https://console.vendor.com/settings/keys'"), []);
  assert.deepEqual(hit("webhook_secret = 'https://hooks.vendor.com/in/q7Zp2Lm9Xw4TbR8s'"), ['generic-secret']);
  assert.deepEqual(hit("api_key = 'https://vendor.com/v?k=q7Zp2Lm9Xw4TbR8s'"), ['generic-secret']);
});
