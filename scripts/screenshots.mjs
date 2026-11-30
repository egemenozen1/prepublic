#!/usr/bin/env node
// Regenerates the README screenshots from the synthetic example repositories
// using a locally installed Chromium-based browser in headless mode.
// Usage: node scripts/screenshots.mjs   (set CHROME_PATH to override the browser)

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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
  ['leaky-service', 'report-light.png', 1440, 1480, 'light', ''],
  ['almost-ready', 'report-dark.png', 1440, 1480, 'dark', ''],
  ['release-ready', 'report-clear.png', 1440, 1240, 'light', ''],
  ['leaky-service', 'report-mobile.png', 520, 1640, 'dark', ''],
  ['leaky-service', 'report-checklist.png', 1440, 1220, 'dark', '#tab=checklist'],
];

const work = mkdtempSync(join(tmpdir(), 'prepublic-shots-'));
try {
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
