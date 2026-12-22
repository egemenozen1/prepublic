import { mkdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, isAbsolute } from 'node:path';
import { scanRepository } from './scan.js';
import { renderHtml } from './report/html.js';
import { renderMarkdown } from './report/markdown.js';
import { SEVERITIES, SEVERITY_RANK } from './findings.js';
import { VERSION } from './version.js';

const HELP = `Prepublic ${VERSION}: check a Git repository before you make it public.

Usage
  prepublic [path] [options]
  prepublic --demo [leaky-service|almost-ready|release-ready]

Output
  -o, --out <file>          Write the report to <file>; format follows the extension (.html, .md, .json)
  -f, --format <fmt>        html (default), md or json
      --stdout              Print the md/json report to stdout instead of writing a file
      --no-open             Do not open the HTML report in your browser
  -q, --quiet               Only print errors and the report path

Scan
      --no-history          Skip Git history checks
      --no-snippets         Leave redacted evidence lines out of the report
      --gitleaks <mode>     auto (default: use if installed), off, or require
      --gitleaks-path <bin> Path to a gitleaks executable
      --max-file-mb <n>     Skip content checks for files larger than n MB (default 2)
      --max-history-mb <n>  Stop the history content scan after n MB of patches (default 512)

CI
      --fail-on <severity>  Exit with code 1 if a finding is at or above: critical, high, medium, low, info

      --demo [name]         Scan a generated synthetic repository (default leaky-service)
  -h, --help                Show this help
  -v, --version             Show the version

Prepublic never modifies the repository, makes no network requests and never
writes raw secret values into reports. A clean report is not a guarantee.`;

export function parseArgs(argv) {
  const o = { path: '.', format: null, out: null, stdout: false, open: true, quiet: false, history: true, snippets: true, gitleaks: 'auto', gitleaksPath: null, maxFileMb: 2, maxHistoryMb: 512, failOn: null, help: false, version: false, demo: null };
  const need = (i, flag) => {
    if (i >= argv.length || argv[i].startsWith('-')) throw new UsageError(`${flag} needs a value.`);
    return argv[i];
  };
  let positional = 0;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h': case '--help': o.help = true; break;
      case '-v': case '--version': o.version = true; break;
      case '-o': case '--out': o.out = need(++i, a); break;
      case '-f': case '--format': o.format = need(++i, a); break;
      case '--stdout': o.stdout = true; break;
      case '--no-open': o.open = false; break;
      case '-q': case '--quiet': o.quiet = true; break;
      case '--no-history': o.history = false; break;
      case '--no-snippets': o.snippets = false; break;
      case '--gitleaks': o.gitleaks = need(++i, a); break;
      case '--gitleaks-path': o.gitleaksPath = need(++i, a); break;
      case '--max-file-mb': o.maxFileMb = Number(need(++i, a)); break;
      case '--max-history-mb': o.maxHistoryMb = Number(need(++i, a)); break;
      case '--fail-on': o.failOn = need(++i, a); break;
      case '--demo':
        o.demo = DEMOS.includes(argv[i + 1]) ? argv[++i] : 'leaky-service';
        break;
      default:
        if (a.startsWith('-')) throw new UsageError(`Unknown option ${a}. Run prepublic --help.`);
        if (positional++) throw new UsageError('Only one repository path can be given.');
        o.path = a;
    }
  }
  if (o.demo && positional) throw new UsageError('--demo scans a generated repository; do not pass a path as well.');
  if (o.out && !o.format) {
    const ext = extname(o.out).toLowerCase();
    o.format = ext === '.md' || ext === '.markdown' ? 'md' : ext === '.json' ? 'json' : 'html';
  }
  o.format = o.format || (o.stdout ? 'json' : 'html');
  if (!['html', 'md', 'json'].includes(o.format)) throw new UsageError('--format must be html, md or json.');
  if (o.stdout && o.format === 'html') throw new UsageError('--stdout supports md and json only.');
  if (!['auto', 'off', 'require'].includes(o.gitleaks)) throw new UsageError('--gitleaks must be auto, off or require.');
  if (o.failOn && !SEVERITIES.includes(o.failOn)) throw new UsageError(`--fail-on must be one of ${SEVERITIES.join(', ')}.`);
  for (const k of ['maxFileMb', 'maxHistoryMb']) if (!(o[k] > 0)) throw new UsageError(`--${k === 'maxFileMb' ? 'max-file-mb' : 'max-history-mb'} must be a positive number.`);
  return o;
}

export class UsageError extends Error {}

const DEMOS = ['leaky-service', 'almost-ready', 'release-ready'];

const useColor = !process.env.NO_COLOR && (process.env.FORCE_COLOR ? process.env.FORCE_COLOR !== '0' : process.stdout.isTTY && process.env.TERM !== 'dumb');
const paint = (code) => (s) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));
const c = {
  bold: paint('1'), dim: paint('2'), lime: paint('38;5;154'), yellow: paint('38;5;221'),
  inv: (s, col) => (useColor ? `\x1b[1;48;5;${col};38;5;16m ${s} \x1b[0m` : `[${s}]`),
};

// File names come from the scanned repository: never let them drive the terminal.
const plain = (v) => String(v).replace(/[\u0000-\u001f\u007f-\u009f]/g, '?');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function summarize(r) {
  const lines = [];
  const meta = [r.repo.branch, r.repo.head].filter(Boolean).join(' @ ');
  lines.push(`${c.lime(c.bold('Prepublic'))} ${c.dim(VERSION)}  ${c.bold(plain(r.repo.name))}${meta ? c.dim(`  ${plain(meta)}`) : ''}`, '');
  const col = { blocked: 203, review: 221, clear: 154 }[r.verdict.level];
  const { blockers, toReview } = r.verdict;
  const count = [blockers && `${plural(blockers, 'problem')} to fix first`, toReview && `${toReview} to check`].filter(Boolean).join(', ');
  lines.push(`  ${c.inv(r.verdict.label.toUpperCase(), col)}${count ? `  ${count}` : ''}`, '');

  r.nextSteps.forEach((s, i) => {
    lines.push(`  ${c.bold(`${i + 1}. ${plain(s.title)}`)}`);
    if (s.note) lines.push(...wrap(plain(s.note), 88).map((l) => `     ${c.dim(l)}`));
    const width = Math.min(46, Math.max(0, ...s.items.filter((it) => it.where).map((it) => it.label.length)));
    s.items.forEach((it, n) => {
      const label = plain(it.label);
      if (s.id === 'remove') lines.push(`     ${label}`, `       ${c.yellow(plain(it.where || ''))}`);
      else lines.push(`     ${it.where ? `${label.padEnd(width)}  ${c.yellow(plain(it.where))}` : label}`);
      if (it.command) lines.push(`       ${c.lime(plain(it.command))}`);
      // Two findings with the same fix (an AWS key pair) share one hint.
      if (it.hint && it.hint !== s.items[n + 1]?.hint) wrap(plain(it.hint), 84).forEach((l, k) => lines.push(`       ${c.dim(`${k ? ' ' : '→'} ${l}`)}`));
    });
    for (const cmd of s.commands) lines.push(`       ${c.lime(plain(cmd))}`);
    lines.push('');
  });
  if (r.nextSteps.length) lines.push(`  ${c.bold(`${r.nextSteps.length + 1}. Run npx prepublic again`)} until nothing is left to fix.`, '');
  else lines.push('  Nothing in the files or the Git history blocks publication. Before you switch it to public, look', '  at what this scan cannot see: issues, pull requests, wiki, CI logs and releases.', '');

  const minor = r.findings.filter((f) => SEVERITY_RANK[f.severity] > SEVERITY_RANK.medium);
  if (minor.length) lines.push(...wrap(`Optional: ${minor.slice(0, 6).map((f) => plain(f.title)).join(' · ')}${minor.length > 6 ? ` · ${minor.length - 6} more` : ''}`, 92).map((l) => c.dim(`  ${l}`)), '');

  const w = r.coverage.worktree;
  const h = r.coverage.history;
  const g = r.coverage.gitleaks;
  lines.push(c.dim(`  Checked ${plural(w.files, 'file')} and ${h.enabled ? `${plural(h.commitsScanned, 'commit')}${h.truncated ? ' (stopped early, see report)' : ''}` : 'no history'} in ${(r.durationMs / 1000).toFixed(1)} s · Gitleaks ${g?.ran ? `v${g.version}` : g?.mode === 'off' ? 'off' : g?.error || 'not run'}`));
  if (w.untracked) lines.push(c.yellow(`  ${plural(w.untracked, 'file is', 'files are')} not in Git yet: only the names were checked, not the content.`));
  lines.push(c.dim('  A clean result is not a guarantee: unknown or unusual secrets can be missed.'));
  return lines.join('\n');
}

function wrap(text, width) {
  const out = [''];
  for (const word of text.split(' ')) {
    if (out[out.length - 1] && out[out.length - 1].length + word.length + 1 > width) out.push('');
    out[out.length - 1] += (out[out.length - 1] ? ' ' : '') + word;
  }
  return out;
}

function defaultOut(r, format) {
  const ts = r.generatedAt.replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const safe = r.repo.name.replace(/[^\w.-]+/g, '-');
  return join(tmpdir(), 'prepublic', `${safe}-${ts}.${format}`);
}

function openInBrowser(file) {
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [file]] : process.platform === 'darwin' ? ['open', [file]] : ['xdg-open', [file]];
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch { /* best effort */ }
}

export async function main(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  let o;
  try {
    o = parseArgs(argv);
  } catch (err) {
    stderr.write(`prepublic: ${err.message}\n`);
    return 2;
  }
  if (o.help) { stdout.write(`${HELP}\n`); return 0; }
  if (o.version) { stdout.write(`${VERSION}\n`); return 0; }

  let report;
  let demoDir = null;
  try {
    if (o.demo) {
      // The generator ships with the package and creates fake data only.
      const { createExamples } = await import('../scripts/make-examples.mjs');
      demoDir = await mkdtemp(join(tmpdir(), 'prepublic-demo-'));
      o.path = createExamples(demoDir, { only: [o.demo] })[o.demo];
      if (!o.quiet && !o.stdout) stderr.write(c.dim(`Demo: generated a synthetic repository with fake secrets (${o.demo}).\n`));
    }
    if (!o.quiet && !o.stdout) stderr.write(c.dim(`Scanning ${o.demo || (o.path === '.' ? 'current directory' : o.path)} (read-only)…\n`));
    report = await scanRepository(resolve(o.path), {
      history: o.history, snippets: o.snippets, gitleaks: o.gitleaks,
      gitleaksCommand: o.gitleaksPath ? [o.gitleaksPath] : null,
      maxFileBytes: Math.round(o.maxFileMb * 1024 * 1024), maxHistoryBytes: Math.round(o.maxHistoryMb * 1024 * 1024),
    });
  } catch (err) {
    stderr.write(`prepublic: ${err.message}\n`);
    return 2;
  } finally {
    if (demoDir) await rm(demoDir, { recursive: true, force: true }).catch(() => {});
  }

  const body = o.format === 'html' ? renderHtml(report) : o.format === 'md' ? renderMarkdown(report) : `${JSON.stringify(report, null, 2)}\n`;
  if (o.stdout) {
    stdout.write(body);
  } else {
    const out = o.out ? resolve(o.out) : defaultOut(report, o.format);
    try {
      await mkdir(dirname(out), { recursive: true });
      await writeFile(out, body, { encoding: 'utf8', mode: 0o600 });
    } catch (err) {
      stderr.write(`prepublic: could not write report: ${err.message}\n`);
      return 2;
    }
    if (!o.quiet) stdout.write(`${summarize(report)}\n\n`);
    stdout.write(`${c.lime('Report')} ${out}\n`);
    const repoRoot = resolve(o.path);
    const rel = relative(repoRoot, out);
    if (!o.demo && rel && !rel.startsWith('..') && !isAbsolute(rel) && !o.quiet) {
      stderr.write(c.yellow('Note: the report is inside the repository. It contains no secret values, but keep it out of commits (add it to .gitignore).\n'));
    }
    if (o.format === 'html' && o.open && process.stdout.isTTY && !process.env.CI) openInBrowser(out);
  }

  if (o.failOn) {
    const limit = SEVERITY_RANK[o.failOn];
    if (report.findings.some((f) => SEVERITY_RANK[f.severity] <= limit)) return 1;
  }
  return 0;
}
