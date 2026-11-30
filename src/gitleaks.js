// Optional Gitleaks integration. Gitleaks is only used when it is already
// installed (or a path is given); Prepublic never downloads it.
//
// Gitleaks runs with --redact, writes its report to a private temp directory
// that is deleted afterwards, and Prepublic drops the Secret/Match fields from
// every result anyway, so raw values never reach a Prepublic report.

import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeFinding, REFS } from './findings.js';
import { maskPersonalPaths } from './rules/personal.js';

function run(cmd, args, { timeoutMs }) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' } });
    } catch (err) {
      resolve({ error: err });
      return;
    }
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => { child.kill(); resolve({ error: new Error('timed out') }); }, timeoutMs);
    child.stdout.on('data', (c) => { if (stdout.length < 65536) stdout += c; });
    child.stderr.on('data', (c) => { if (stderr.length < 65536) stderr += c; });
    child.on('error', (error) => { clearTimeout(timer); resolve({ error }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

/**
 * @param {string} root repository root
 * @param {{mode: 'auto'|'off'|'require', command?: string[], timeoutMs?: number}} opts
 * `command` is the executable plus any leading arguments (defaults to ['gitleaks']).
 */
export async function runGitleaks(root, { mode = 'auto', command = ['gitleaks'], timeoutMs = 10 * 60 * 1000 } = {}) {
  const status = { mode, available: false, ran: false, version: null, findings: 0, error: null };
  if (mode === 'off') return { status, results: [] };
  const [bin, ...pre] = command;

  const ver = await run(bin, [...pre, 'version'], { timeoutMs: 15000 });
  if (ver.error || ver.code !== 0) {
    status.error = ver.error?.code === 'ENOENT' || /not found|ENOENT/i.test(String(ver.error?.message)) ? 'not installed' : `unavailable (${(ver.error?.message || ver.stderr || `exit ${ver.code}`).toString().trim().slice(0, 120)})`;
    return { status, results: [] };
  }
  status.available = true;
  status.version = ver.stdout.trim().split('\n')[0].replace(/^v/, '').slice(0, 40);

  const dir = await mkdtemp(join(tmpdir(), 'prepublic-gl-'));
  const reportPath = join(dir, 'report.json');
  try {
    const res = await run(bin, [
      ...pre, 'git', '--redact', '--no-banner', '--exit-code', '0', '--log-level', 'error',
      '--report-format', 'json', '--report-path', reportPath, root,
    ], { timeoutMs });
    if (res.error || res.code !== 0) {
      status.error = `scan failed (${(res.error?.message || res.stderr || `exit ${res.code}`).toString().trim().split('\n')[0].slice(0, 160)})`;
      return { status, results: [] };
    }
    let parsed;
    try {
      parsed = JSON.parse(await readFile(reportPath, 'utf8'));
    } catch (err) {
      status.error = `could not read report (${err.message.slice(0, 80)})`;
      return { status, results: [] };
    }
    if (!Array.isArray(parsed)) parsed = [];
    status.ran = true;
    // Keep only non-sensitive metadata. Secret, Match, Author, Email, Message and Line are discarded.
    const results = parsed.map((r) => ({
      ruleId: String(r.RuleID || 'unknown').slice(0, 80),
      description: String(r.Description || '').slice(0, 200),
      file: String(r.File || ''),
      line: Number.isInteger(r.StartLine) ? r.StartLine : null,
      commit: typeof r.Commit === 'string' && /^[0-9a-f]{7,64}$/i.test(r.Commit) ? r.Commit.slice(0, 7) : null,
      entropy: typeof r.Entropy === 'number' ? Math.round(r.Entropy * 100) / 100 : null,
    }));
    status.findings = results.length;
    return { status, results };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Turn Gitleaks results into Prepublic findings, grouped per rule and file. */
export function gitleaksFindings(results, { trackedSet, root }) {
  const groups = new Map();
  for (const r of results) {
    let file = r.file.replace(/\\/g, '/');
    const rootFwd = root.replace(/\\/g, '/');
    if (file.startsWith(`${rootFwd}/`)) file = file.slice(rootFwd.length + 1);
    file = maskPersonalPaths(file);
    const key = `${r.ruleId}|${file}`;
    if (!groups.has(key)) groups.set(key, { ...r, file, locations: [], commits: new Set() });
    const g = groups.get(key);
    g.locations.push({ path: file, line: r.line ?? undefined, commit: r.commit ?? undefined });
    if (r.commit) g.commits.add(r.commit);
  }
  return [...groups.values()].map((g) => {
    const current = trackedSet.has(g.file);
    return makeFinding({
      ruleId: `gitleaks/${g.ruleId}`, category: current ? 'secrets' : 'history', severity: 'high', confidence: 'medium', source: 'gitleaks',
      title: g.description || `Gitleaks: ${g.ruleId}`,
      summary: `Gitleaks rule "${g.ruleId}" matched ${g.locations.length} time${g.locations.length > 1 ? 's' : ''} in ${g.file} across ${g.commits.size || 1} commit${g.commits.size > 1 ? 's' : ''}${current ? '' : ' (file no longer tracked)'}.`,
      why: 'Gitleaks scans the full history with a large, maintained rule set. Its matches are strong signals but may include false positives.',
      actions: [
        'Verify the match locally with `gitleaks git` (values are not included in this report).',
        'If real: rotate the credential, then remove it from the files and, if needed, from history.',
        'If a false positive: add a `gitleaks:allow` comment or a .gitleaksignore entry.',
      ],
      commands: ['gitleaks git --redact -v .'],
      locations: g.locations, references: [REFS.gitleaks, REFS.rotate], key: `${g.ruleId}|${g.file}`,
    });
  });
}
