// Self-contained HTML report: one file, no external resources, strict CSP
// (scripts and styles allowed only by hash), data embedded as inert JSON.

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { renderMarkdown } from './markdown.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const UI = join(HERE, 'ui');
const load = (f) => readFileSync(join(UI, f), 'utf8');
const sha = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

// Geist and Geist Mono (SIL OFL 1.1, see fonts/OFL.txt) are embedded as data
// URIs so the report renders identically offline and never requests a font.
const FONTS = [
  ['Prepublic Sans', 'geist-latin-wght-normal.woff2', '100 900'],
  ['Prepublic Mono', 'geist-mono-latin-wght-normal.woff2', '100 900'],
];
let fontCss;
function fontFaces() {
  fontCss ??= FONTS.map(([family, file, weight]) => {
    const b64 = readFileSync(join(HERE, 'fonts', file)).toString('base64');
    return `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${b64}) format("woff2");font-weight:${weight};font-style:normal;font-display:swap}`;
  }).join('\n');
  return fontCss;
}

/** Serialize JSON so it can never terminate the surrounding <script> element. */
export function safeJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
    .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
}

export function renderHtml(report) {
  const template = load('template.html');
  const styles = `${fontFaces()}\n${load('styles.css')}`;
  // Lucide icons (ISC, see ui/LICENSE-lucide.txt) are prepended to the app script.
  const script = `${load('icons.js')}
${load('app.js')}`;
  const csp = [
    "default-src 'none'",
    `style-src ${sha(styles)}`,
    `script-src ${sha(script)}`,
    'img-src data:',
    'font-src data:',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  const data = safeJson({ report, markdown: renderMarkdown(report) });
  const parts = { CSP: csp, STYLES: styles, DATA: data, SCRIPT: script };
  // Single pass, so inserted content is never re-scanned for placeholders.
  return template.replace(/__(CSP|STYLES|DATA|SCRIPT)__/g, (_, k) => parts[k]);
}
