import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { userInfo } from 'node:os';
import { scanRepository, sanitizeReport } from '../src/scan.js';
import { renderHtml, safeJson } from '../src/report/html.js';
import { renderMarkdown } from '../src/report/markdown.js';
import { setupExamples, rawSecretValues } from './helpers.js';

test('reports never contain raw secrets, absolute repo paths or unmasked user names', async (t) => {
  const { repos } = setupExamples(t);
  const r = await scanRepository(repos['leaky-service'], { gitleaks: 'off' });
  const outputs = { json: JSON.stringify(r), md: renderMarkdown(r), html: renderHtml(r) };
  const secrets = rawSecretValues();
  for (const [kind, text] of Object.entries(outputs)) {
    for (const v of secrets) {
      assert.ok(!text.includes(v), `${kind} report contains a raw secret value`);
      assert.ok(!text.includes(v.slice(-12)), `${kind} report contains the tail of a secret value`);
    }
    assert.ok(!text.includes(repos['leaky-service']), `${kind} report contains the absolute repository path`);
    assert.ok(!text.includes(repos['leaky-service'].replace(/\\/g, '/')), `${kind} report contains the absolute repository path`);
    assert.ok(!/jordan\.doe@|jordan\.doe\\|Users\\\\jordan|\/home\/jordan|\/Users\/jordan/.test(text), `${kind} report contains an unmasked personal path or email`);
    const me = userInfo().username;
    if (me.length > 3) assert.ok(!text.toLowerCase().includes(`users\\${me.toLowerCase()}`) && !text.toLowerCase().includes(`users/${me.toLowerCase()}`), `${kind} report contains the scanning user's home path`);
  }
});

test('--no-snippets removes all evidence lines', async (t) => {
  const { repos } = setupExamples(t);
  const r = await scanRepository(repos['leaky-service'], { gitleaks: 'off', snippets: false });
  assert.ok(r.findings.every((f) => f.evidence.length === 0));
});

test('sanitizeReport re-redacts secrets that slipped into any field', () => {
  const tok = ['gh', 'p_'].join('') + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
  const dirty = { findings: [{ summary: `oops ${tok}`, nested: [{ note: `C:\\Users\\casey\\x ${tok}` }] }], path: '/srv/repos/thing/file' };
  const clean = sanitizeReport(dirty, '/srv/repos/thing');
  const text = JSON.stringify(clean);
  assert.ok(!text.includes(tok));
  assert.ok(!text.includes('casey'));
  assert.ok(text.includes('<repo>/file'));
});

test('HTML is self-contained with a strict, hash-based CSP', async (t) => {
  const { repos } = setupExamples(t);
  const html = renderHtml(await scanRepository(repos['almost-ready'], { gitleaks: 'off' }));
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(csp, /default-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|https?:/);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const hash = (s) => `sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}`;
  assert.ok(csp.includes(hash(script)), 'script hash missing from CSP');
  assert.ok(csp.includes(hash(style)), 'style hash missing from CSP');
  assert.doesNotMatch(html, /<(script|link|img|iframe)[^>]+(src|href)=["']?https?:/i, 'external resource reference');
  assert.doesNotMatch(html, /\sstyle="/, 'inline style attribute would be blocked by the CSP');
  // Fonts are embedded, so the report renders the same offline and never fetches one.
  assert.match(csp, /font-src data:/);
  assert.equal((style.match(/@font-face\{font-family:"Prepublic (Sans|Mono)";src:url\(data:font\/woff2;base64,/g) || []).length, 2);
  // Only data URIs and in-document fragment references (#id, or %23id inside a data URI) are allowed.
  assert.doesNotMatch(style, /url\(\s*(?!["']?(?:data:|#|%23))/, 'stylesheet references an external resource');
  assert.match(html, /<title>Prepublic report<\/title>/);
});

test('embedded JSON cannot break out of its script element', () => {
  const evil = { title: '</script><script>alert(1)</script>', sep: '\u2028\u2029', amp: '&lt;' };
  const out = safeJson(evil);
  assert.ok(!out.includes('</script'));
  assert.ok(!out.includes('<'));
  assert.deepEqual(JSON.parse(out), evil);
});

test('markdown report has verdict, checklist, coverage and limitations', async (t) => {
  const { repos } = setupExamples(t);
  const md = renderMarkdown(await scanRepository(repos['leaky-service'], { gitleaks: 'off' }));
  for (const s of ['# Prepublic report: leaky-service', '## Not ready to publish', '## Publication checklist', '## Findings', '## Coverage', '## Limitations', 'Evidence (redacted)']) {
    assert.ok(md.includes(s), `missing: ${s}`);
  }
});
