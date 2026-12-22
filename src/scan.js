// Orchestrates a read-only scan and builds the report model.

import { basename } from 'node:path';
import { gitText, gitNulList, resolveRepo } from './git.js';
import { loadConfig, makePathFilter, CONFIG_FILE } from './config.js';
import { scanWorktree } from './checks/worktree.js';
import { scanHistory } from './checks/history.js';
import { scanProject } from './checks/project.js';
import { runGitleaks, gitleaksFindings } from './gitleaks.js';
import { SEVERITIES, SEVERITY_RANK, CATEGORIES, sortFindings } from './findings.js';
import { findSecretsInLine, redactLine } from './rules/secrets.js';
import { maskPersonalPaths } from './rules/personal.js';
import { buildNextSteps } from './next-steps.js';
import { VERSION } from './version.js';

export const DEFAULTS = {
  history: true,
  gitleaks: 'auto',
  gitleaksCommand: null,
  maxFileBytes: 2 * 1024 * 1024,
  maxHistoryBytes: 512 * 1024 * 1024,
  snippets: true,
};

const PENALTY = { critical: 30, high: 15, medium: 6, low: 2, info: 0 };

/**
 * Scan a repository. Never writes to the repository.
 * @param {string} dir any directory inside the repository
 * @param {Partial<typeof DEFAULTS>} options
 */
export async function scanRepository(dir, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const started = Date.now();
  const root = await resolveRepo(dir);
  const config = await loadConfig(root);
  const isIgnoredPath = makePathFilter(config.ignorePaths);

  const tracked = await gitNulList(['ls-files', '-z', '--cached'], { cwd: root });
  const untracked = await gitNulList(['ls-files', '-z', '--others', '--exclude-standard'], { cwd: root });
  const modified = await gitNulList(['ls-files', '-z', '--modified'], { cwd: root });
  const headShort = (await gitText(['rev-parse', '--short', '--verify', '-q', 'HEAD'], { cwd: root, allowFailure: true })).trim() || null;
  const branch = (await gitText(['symbolic-ref', '--short', '-q', 'HEAD'], { cwd: root, allowFailure: true })).trim() || (headShort ? 'detached HEAD' : null);

  const findings = [];
  const suppressed = { paths: 0, rules: 0, lines: 0 };
  const ctx = {
    root, opts, config, tracked, trackedSet: new Set(tracked), untracked, modified, isIgnoredPath, suppressed,
    worktreeSecrets: new Map(), historyPaths: new Set(), facts: {},
    coverage: {
      worktree: { tracked: tracked.length, files: 0, textFiles: 0, bytes: 0, binary: 0, skippedLarge: 0, symlinks: 0, missing: 0, untracked: 0, maxFileBytes: opts.maxFileBytes },
      history: { enabled: false, commits: 0, commitsScanned: 0, refs: 0, patchBytes: 0, truncated: false, authorEmails: 0, maxBytes: opts.maxHistoryBytes },
      gitleaks: null,
    },
    add(f) {
      if (config.ignoreRules.some((r) => r === f.ruleId || (r.endsWith('*') && f.ruleId.startsWith(r.slice(0, -1))))) {
        suppressed.rules++;
        return null;
      }
      findings.push(f);
      return f;
    },
  };

  await scanWorktree(ctx);
  if (opts.history && headShort) await scanHistory(ctx);
  await scanProject(ctx);

  const gl = await runGitleaks(root, { mode: opts.gitleaks, command: opts.gitleaksCommand || undefined });
  ctx.coverage.gitleaks = gl.status;
  if (gl.results.length) {
    const glFindings = gitleaksFindings(gl.results.filter((r) => !isIgnoredPath(r.file)), { trackedSet: ctx.trackedSet, root });
    // Note overlap with built-in detections instead of duplicating noise.
    for (const f of glFindings) {
      const overlap = findings.find((b) => b.source === 'builtin' && (b.category === 'secrets' || b.category === 'history')
        && b.locations.some((l) => f.locations.some((g) => g.path === l.path && (g.line === l.line || (g.commit && g.commit === l.commit)))));
      if (overlap) {
        overlap.confirmedBy = 'gitleaks';
        continue;
      }
      ctx.add(f);
    }
  }
  if (opts.gitleaks === 'require' && !gl.status.ran) {
    throw new Error(`Gitleaks is required (--gitleaks require) but ${gl.status.error || 'did not run'}.`);
  }

  const report = buildReport({ ctx, findings: sortFindings(findings), root, branch, headShort, durationMs: Date.now() - started });
  return sanitizeReport(report, root);
}

function buildReport({ ctx, findings, root, branch, headShort, durationMs }) {
  const counts = Object.fromEntries(SEVERITIES.map((s) => [s, 0]));
  for (const f of findings) counts[f.severity]++;
  const byCategory = Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, findings.filter((f) => f.category === c).length]));
  const blockers = counts.critical + counts.high;
  const toReview = counts.medium;
  const score = Math.max(0, Math.round(100 - findings.reduce((s, f) => s + PENALTY[f.severity], 0)));
  const level = blockers ? 'blocked' : toReview ? 'review' : 'clear';
  const verdict = {
    level,
    label: { blocked: 'Not ready to publish', review: 'Review before publishing', clear: 'No blockers detected' }[level],
    blockers, toReview,
    note: 'Automated checks reduce risk; they cannot prove that a repository is safe to publish.',
  };

  return {
    schema: 'prepublic/report@1',
    tool: { name: 'Prepublic', version: VERSION },
    generatedAt: new Date().toISOString(),
    durationMs,
    repo: {
      name: basename(root),
      branch,
      head: headShort,
      trackedFiles: ctx.tracked.length,
      ecosystems: ctx.facts.ecosystems || [],
      license: ctx.facts.licenseId || null,
    },
    verdict, score, counts, byCategory,
    categories: CATEGORIES,
    findings,
    nextSteps: buildNextSteps({ findings, repoName: basename(root), hasCommits: Boolean(headShort) }),
    checklist: buildChecklist(ctx, findings),
    coverage: ctx.coverage,
    limitations: buildLimitations(ctx),
    suppressed: { ...ctx.suppressed, config: ctx.config.source, configError: ctx.config.error },
    options: { history: ctx.opts.history, gitleaks: ctx.opts.gitleaks, snippets: ctx.opts.snippets },
  };
}

function buildChecklist(ctx, findings) {
  const any = (pred) => findings.filter(pred);
  const worst = (list) => list.reduce((w, f) => Math.min(w, SEVERITY_RANK[f.severity]), 99);
  const status = (list, failAt = 1) => (!list.length ? 'pass' : worst(list) <= failAt ? 'fail' : 'warn');
  const ids = (prefix) => (f) => f.ruleId.startsWith(prefix);
  const items = [];
  const push = (id, label, st, detail, related = []) => items.push({ id, label, status: st, detail, related });

  const sec = any((f) => f.category === 'secrets');
  push('secrets', 'No secrets in the files you will publish', status(sec), sec.length ? `${sec.length} finding${sec.length > 1 ? 's' : ''}` : 'Built-in rules found nothing', sec.map((f) => f.id));

  const hist = any((f) => f.category === 'history' && f.ruleId !== 'history-large-blob');
  const h = ctx.coverage.history;
  if (!h.enabled) push('history', 'No secrets or sensitive files in Git history', 'skipped', ctx.opts.history ? 'Repository has no commits yet' : 'History scan disabled (--no-history)');
  else push('history', 'No secrets or sensitive files in Git history', hist.length ? status(hist) : h.truncated ? 'warn' : 'pass',
    hist.length ? `${hist.length} finding${hist.length > 1 ? 's' : ''} across ${h.commits} commit${h.commits === 1 ? '' : 's'}` : h.truncated ? `Scan stopped after ${Math.round(h.patchBytes / 1048576)} MB of patches` : `${h.commitsScanned} commit${h.commitsScanned === 1 ? '' : 's'} on ${h.refs} ref${h.refs === 1 ? '' : 's'} scanned`, hist.map((f) => f.id));

  const gl = ctx.coverage.gitleaks;
  const glF = any((f) => f.source === 'gitleaks');
  if (gl?.ran) push('gitleaks', 'Deep secret scan with Gitleaks', glF.length ? 'fail' : 'pass', `Gitleaks ${gl.version}: ${gl.findings} raw match${gl.findings === 1 ? '' : 'es'}`, glF.map((f) => f.id));
  else push('gitleaks', 'Deep secret scan with Gitleaks', 'skipped', gl?.mode === 'off' ? 'Disabled (--gitleaks off)' : `Gitleaks ${gl?.error || 'not available'}. Install it for a broader rule set.`);

  const files = any((f) => f.category === 'files');
  push('files', 'No sensitive files tracked or left unignored', status(files), files.length ? `${files.length} finding${files.length > 1 ? 's' : ''}` : 'Nothing matched', files.map((f) => f.id));

  const priv = any((f) => f.category === 'privacy' && f.ruleId !== 'author-emails');
  push('privacy', 'No personal paths or internal references', priv.length ? 'warn' : 'pass', priv.length ? `${priv.length} finding${priv.length > 1 ? 's' : ''} to review` : 'Nothing matched', priv.map((f) => f.id));

  const emails = any(ids('author-emails'));
  push('emails', 'Commit emails are OK to publish', emails.length ? 'manual' : h.enabled ? 'pass' : 'skipped', emails.length ? 'Review the listed addresses' : h.enabled ? 'Only noreply addresses found' : 'Requires history scan', emails.map((f) => f.id));

  const gi = any((f) => f.ruleId.startsWith('gitignore'));
  push('gitignore', '.gitignore covers secrets and build output', gi.length ? status(gi, 1) : 'pass', gi.length ? gi.map((f) => f.title).join('; ') : 'Common patterns covered', gi.map((f) => f.id));

  const readme = any(ids('readme'));
  push('readme', 'README explains what, why and how', readme.some((f) => f.ruleId === 'readme-missing') ? 'fail' : readme.length ? 'warn' : 'pass', readme.length ? readme.map((f) => f.title).join('; ') : ctx.facts.readme, readme.map((f) => f.id));

  const lic = any(ids('license'));
  push('license', 'A license is present and consistent', lic.some((f) => f.ruleId === 'license-missing') ? 'fail' : lic.length ? 'warn' : 'pass', lic.length ? lic.map((f) => f.title).join('; ') : `${ctx.facts.licenseId || 'License'} in ${ctx.facts.license}`, lic.map((f) => f.id));

  const comm = any((f) => ['contributing-missing', 'security-policy-missing'].includes(f.ruleId));
  push('community', 'Contribution guide and security policy', comm.length ? 'warn' : 'pass', comm.length ? comm.map((f) => f.title).join('; ') : 'CONTRIBUTING and SECURITY present', comm.map((f) => f.id));

  push('tests', 'Automated tests are present', ctx.facts.tests ? 'pass' : 'warn', ctx.facts.tests ? `${ctx.facts.tests} test file${ctx.facts.tests > 1 ? 's' : ''} detected` : 'No tests detected');

  const everSecret = any((f) => f.category === 'secrets' || f.category === 'history');
  if (everSecret.length) push('rotate', 'Rotate every credential that was ever committed', 'manual', 'Removing a secret does not un-leak it. Rotate first, then clean up.');
  push('outside', 'Review what this scan cannot see', 'manual', 'Issues, pull requests, wiki, CI logs, release assets, packages, container images and remote-only branches.');
  push('rights', 'Confirm you have the right to publish', 'manual', 'Employer or client ownership, third-party code and assets, dependency licences.');
  return items;
}

function buildLimitations(ctx) {
  const w = ctx.coverage.worktree;
  const h = ctx.coverage.history;
  const gl = ctx.coverage.gitleaks;
  const out = [
    'Detection is pattern-based. Unknown token formats, encoded, split or low-entropy secrets can be missed, and some findings will be false positives.',
    'Only tracked files (their working-tree versions) and history on local refs are inspected. Remote-only branches, pull requests, issues, wikis, releases, CI logs and published packages are not.',
  ];
  if (w.binary || w.skippedLarge) out.push(`${w.binary} binary file${w.binary === 1 ? '' : 's'} and ${w.skippedLarge} file${w.skippedLarge === 1 ? '' : 's'} over ${Math.round(w.maxFileBytes / 1048576)} MB were not content-scanned.`);
  if (h.enabled) out.push('History scanning reads lines added on every local ref; changes introduced only in merge commits are not content-scanned.');
  if (h.truncated) out.push(`History scan stopped after ${Math.round(h.patchBytes / 1048576)} MB of patches; older commits were not content-scanned. Raise --max-history-mb to scan everything.`);
  if (!gl?.ran) out.push('Gitleaks did not run, so only the built-in Prepublic rules were applied.');
  if (ctx.suppressed.paths || ctx.suppressed.rules) out.push(`${ctx.suppressed.paths} path${ctx.suppressed.paths === 1 ? '' : 's'} and ${ctx.suppressed.rules} finding${ctx.suppressed.rules === 1 ? '' : 's'} were suppressed by ${CONFIG_FILE}.`);
  if (ctx.suppressed.lines) out.push(`${ctx.suppressed.lines} line${ctx.suppressed.lines === 1 ? ' was' : 's were'} skipped because of a prepublic:allow comment.`);
  out.push('A clean result is not a guarantee of safety. Use this report as a review aid, not a certification.');
  return out;
}

/**
 * Defence in depth: walk every string in the report, re-redact anything that
 * still looks like a secret, mask personal paths and remove the absolute
 * repository path.
 */
export function sanitizeReport(report, root) {
  const variants = [root, root.replace(/\//g, '\\'), root.replace(/\\/g, '/')].filter((v) => v && v.length > 3);
  const clean = (s) => {
    let out = s;
    for (const v of variants) out = out.split(v).join('<repo>');
    const hits = findSecretsInLine(out);
    if (hits.some((h) => h.rule.id !== 'private-key')) out = redactLine(out, hits, Math.max(out.length, 160));
    return maskPersonalPaths(out);
  };
  const walk = (v) => {
    if (typeof v === 'string') return clean(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(report);
}
