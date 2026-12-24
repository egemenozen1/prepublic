#!/usr/bin/env node
// Regenerates the README screenshots from the synthetic example repositories
// using a locally installed Chromium-based browser in headless mode.
// Usage: node scripts/screenshots.mjs   (set CHROME_PATH to override the browser)

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createExamples } from './make-examples.mjs';
import { scanRepository } from '../src/scan.js';
import { renderHtml } from '../src/report/html.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'screenshots');

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean);
const browser = candidates.find((p) => existsSync(p));
if (!browser) {
  console.error('No Chromium-based browser found. Set CHROME_PATH.');
  process.exit(1);
}

// [example, file, width, height, theme, url hash]
// Headless Chromium enforces a minimum window width of about 500 px, so the
// phone capture uses 520 px, which still gets the small-screen layout.
const SHOTS = [
  ['leaky-service', 'report-overview.png', 1440, 800, 'light', ''],
  ['leaky-service', 'report-light.png', 1440, 1480, 'light', ''],
  ['almost-ready', 'report-dark.png', 1440, 1480, 'dark', ''],
  ['release-ready', 'report-clear.png', 1440, 1240, 'light', ''],
  ['leaky-service', 'report-mobile.png', 520, 1640, 'dark', ''],
  ['leaky-service', 'report-checklist.png', 1440, 1220, 'dark', '#tab=checklist'],
];

const MONO = readFileSync(join(ROOT, 'src', 'report', 'fonts', 'geist-mono-latin-wght-normal.woff2')).toString('base64');

/**
 * The real terminal output of `prepublic --demo`, colors included, as a page.
 * Shortened so it stays readable in the README column: the verdict, the first
 * credentials, then only the headings of the following steps.
 */
function terminalPage() {
  const res = spawnSync(process.execPath, [join(ROOT, 'bin', 'prepublic.js'), '--demo', '--no-open', '--gitleaks', 'off'], { encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '1', NO_COLOR: '' } });
  if (res.status !== 0) throw new Error(res.stderr);
  const lines = res.stdout.trimEnd().split('\n');
  const plain = lines.map((l) => l.replace(/\x1b\[[\d;]*m/g, ''));
  const steps = plain.flatMap((l, i) => (/^ {2}\d\. /.test(l) ? [i] : []));
  if (steps.length < 4) throw new Error('Unexpected demo output: fewer than four steps');
  const located = plain.flatMap((l, i) => (i > steps[0] && i < steps[1] && /\S {2,}\S+(:\d+| in commit \w+)$/.test(l) ? [i] : []));
  const more = '     \x1b[2m…\x1b[0m';
  const start = plain.findIndex((l) => l.startsWith('Prepublic '));
  const text = [...lines.slice(start, steps[0] + 1), ...located.slice(0, 5).map((i) => lines[i]), more,
    ...steps.slice(1, 4).flatMap((i) => [lines[i], more])].join('\n');
  const css = { 1: 'font-weight:700', 2: 'color:#8b949e', '38;5;154': 'color:#a6e22e', '38;5;221': 'color:#ffd75f' };
  let open = 0;
  const html = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\x1b\[([\d;]+)m/g, (_, code) => {
    if (code === '0') { const close = '</span>'.repeat(open); open = 0; return close; }
    open++;
    const badge = code.match(/^1;48;5;(\d+);/);
    return `<span style="${badge ? `font-weight:700;color:#111;background:${{ 203: '#ff5f5f', 221: '#ffd75f', 154: '#afff00' }[badge[1]]}` : css[code] || ''}">`;
  });
  return { rows: text.split('\n').length + 2, page: `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:'Geist Mono';font-weight:100 900;src:url(data:font/woff2;base64,${MONO})}</style><body style="margin:0;background:#0d1117;color:#e6edf3"><pre style="margin:0;padding:20px 24px;font:14px/20px 'Geist Mono','Cascadia Mono',Consolas,Menlo,monospace"><span style="color:#8b949e">$</span> npx prepublic --demo  <span style="color:#8b949e"># demo repository, fake secrets</span>\n\n${html}</pre>` };
}

const work = mkdtempSync(join(tmpdir(), 'prepublic-shots-'));
try {
  const term = terminalPage();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(work, 'terminal.html'), term.page);
  execFileSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${mkdtempSync(join(work, 'profile-'))}`,
    '--force-device-scale-factor=2', '--virtual-time-budget=3000', `--window-size=600,${term.rows * 20 + 40}`, `--screenshot=${join(OUT, 'terminal.png')}`, pathToFileURL(join(work, 'terminal.html')).href], { stdio: 'ignore', timeout: 60000 });
  console.log('wrote docs/screenshots/terminal.png');
  const repos = createExamples(join(work, 'repos'));
  mkdirSync(OUT, { recursive: true });
  const rendered = {};
  for (const [name, file, w, hgt, theme, hash] of SHOTS) {
    if (!rendered[name]) {
      rendered[name] = join(work, `${name}.html`);
      writeFileSync(rendered[name], renderHtml(await scanRepository(repos[name], { gitleaks: 'off' })));
    }
    const profile = mkdtempSync(join(work, 'profile-'));
    execFileSync(browser, [
      '--headless=new', '--force-prefers-reduced-motion', '--disable-gpu', '--lang=en-US', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      `--user-data-dir=${profile}`, '--force-device-scale-factor=2', `--window-size=${w},${hgt}`,
      `--blink-settings=preferredColorScheme=${theme === 'light' ? 1 : 0}`,
      '--virtual-time-budget=3000', `--screenshot=${join(OUT, file)}`, pathToFileURL(rendered[name]).href + hash,
    ], { stdio: 'ignore', timeout: 60000 });
    console.log(`wrote docs/screenshots/${file}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
