// Inspect the files that would be published: tracked files in the working tree.

import { lstat, readFile, readlink } from 'node:fs/promises';
import { join, resolve, isAbsolute, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { findSecretsInLine, redactLine, maskValue, isLikelyFixturePath } from '../rules/secrets.js';
import { classifySensitive, classifyJunk, LARGE_FILE_WARN, LARGE_FILE_HIGH, LARGE_FILE_BLOCK } from '../rules/files.js';
import { findPersonalPaths, maskPersonalPaths, INTERNAL_MARKERS, findInternalNetworkRef } from '../rules/personal.js';
import { makeFinding, shq, REFS, SEVERITY_RANK } from '../findings.js';

export const secretKey = (ruleId, value) => `${ruleId}\0${createHash('sha256').update(value).digest('hex')}`;

const LOCKFILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Pipfile\.lock|Cargo\.lock|composer\.lock|Gemfile\.lock|go\.sum|bun\.lockb)$/;
const NOISY_FOR_NETWORK = /\.(min\.js|min\.css|svg|map|lock)$/i;

const fmtSize = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

function isBinary(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

export async function scanWorktree(ctx) {
  const { root, tracked, opts } = ctx;
  const secretGroups = new Map(); // ruleId|path -> group
  const junk = new Map(); // ruleId -> {rule, paths}
  const personal = { locations: [], evidence: [], users: new Set(), count: 0 };
  const markers = { locations: [], evidence: [], count: 0 };
  const network = { locations: [], kinds: new Set(), count: 0 };
  const large = [];

  const cov = ctx.coverage.worktree;

  for (let i = 0; i < tracked.length; i += 32) {
    const batch = tracked.slice(i, i + 32);
    const results = await Promise.all(batch.map((p) => readTracked(root, p, opts.maxFileBytes)));
    for (const r of results) {
      const { path } = r;
      if (ctx.isIgnoredPath(path)) { ctx.suppressed.paths++; continue; }
      if (r.missing) { cov.missing++; continue; }
      if (r.symlink) {
        cov.symlinks++;
        if (r.outside) {
          ctx.add(makeFinding({
            ruleId: 'symlink-outside', category: 'hygiene', severity: 'low', title: 'Symlink points outside the repository',
            summary: `${path} links to a location outside the repository.`,
            why: 'Links to absolute or parent paths break for everyone else and can reveal your local directory layout.',
            actions: ['Replace the link with a relative link inside the repository or remove it.'],
            locations: [{ path }], key: path,
          }));
        }
        continue;
      }
      if (r.directory) continue; // submodule gitlink
      cov.files++;
      cov.bytes += r.size;

      // Size
      if (r.size >= LARGE_FILE_WARN) large.push({ path, size: r.size });

      // Path-based classification
      const sens = classifySensitive(path);
      if (sens) handleSensitive(ctx, sens, path, r);
      const j = classifyJunk(path);
      if (j) {
        if (!junk.has(j.id)) junk.set(j.id, { rule: j, paths: [] });
        junk.get(j.id).paths.push(path);
      }

      if (!r.content) {
        if (r.binary) cov.binary++;
        else if (r.tooLarge) cov.skippedLarge++;
        continue;
      }
      cov.textFiles++;
      const lines = r.content.split(/\r?\n/);
      const lock = LOCKFILE.test(path);
      for (let ln = 0; ln < lines.length; ln++) {
        const line = lines[ln];
        if (!line) continue;
        if (/prepublic:allow/i.test(line)) { ctx.suppressed.lines++; continue; }
        const hits = findSecretsInLine(line, { path });
        if (hits.length) {
          const evidence = opts.snippets ? maskPersonalPaths(redactLine(line, hits)) : null;
          for (const h of hits) {
            const key = `${h.rule.id}|${path}`;
            let g = secretGroups.get(key);
            if (!g) {
              g = { rule: h.rule, path, lines: [], evidence: [], severity: h.severity, confidence: h.confidence, previews: new Set(), keys: new Set() };
              secretGroups.set(key, g);
            }
            g.lines.push(ln + 1);
            if (SEVERITY_RANK[h.severity] < SEVERITY_RANK[g.severity]) g.severity = h.severity;
            if (evidence && g.evidence.length < 3) g.evidence.push(`L${ln + 1}: ${evidence}`);
            g.previews.add(maskValue(h.rule, h.value));
            const sk = secretKey(h.rule.id, h.value);
            g.keys.add(sk);
            ctx.worktreeSecrets.set(sk, g);
          }
        }
        if (!lock) {
          const pp = findPersonalPaths(line);
          if (pp.length) {
            personal.count++;
            pp.forEach((p) => personal.users.add(p.user.toLowerCase()));
            if (personal.locations.length < 50) personal.locations.push({ path, line: ln + 1 });
            if (opts.snippets && personal.evidence.length < 5) personal.evidence.push(`${path}:${ln + 1}: ${clip(maskPersonalPaths(redactLine(line, findSecretsInLine(line))))}`);
          }
          if (INTERNAL_MARKERS.test(line) && !/prepublic|INTERNAL_MARKERS/.test(line)) {
            markers.count++;
            if (markers.locations.length < 50) markers.locations.push({ path, line: ln + 1 });
            if (opts.snippets && markers.evidence.length < 5) markers.evidence.push(`${path}:${ln + 1}: ${clip(maskPersonalPaths(redactLine(line, findSecretsInLine(line))))}`);
          }
          if (!NOISY_FOR_NETWORK.test(path)) {
            const net = findInternalNetworkRef(line);
            if (net) {
              network.count++;
              network.kinds.add(net.kind);
              if (network.locations.length < 50) network.locations.push({ path, line: ln + 1 });
            }
          }
        }
      }
    }
  }

  for (const g of secretGroups.values()) {
    const fixture = isLikelyFixturePath(g.path);
    g.finding = ctx.add(makeFinding({
      ruleId: `secret/${g.rule.id}`, category: 'secrets', severity: g.severity, confidence: g.confidence,
      title: g.rule.title,
      summary: `${g.lines.length} occurrence${g.lines.length > 1 ? 's' : ''} in ${g.path} (${[...g.previews].slice(0, 2).join(', ')}).${fixture ? ' The path looks like a test fixture or documentation; confirm the value is fake.' : ''}`,
      why: 'Anyone who can read the repository can use a published credential. Bots scan new public repositories within minutes.',
      actions: [
        'Revoke or rotate the credential at its provider first; deleting it from the file is not enough.',
        'Load the value from an environment variable or a secret manager instead of source code.',
        'If the value is a fake fixture, mark the line with a `prepublic:allow` comment or add the path to `.prepublic.json`.',
      ],
      locations: g.lines.map((line) => ({ path: g.path, line })),
      evidence: g.evidence,
      references: [REFS.rotate],
      key: `${g.rule.id}|${g.path}`,
    }));
  }

  for (const { rule, paths } of junk.values()) {
    const dirs = [...new Set(paths.map((p) => topDir(p, rule.id)))];
    ctx.add(makeFinding({
      ruleId: `junk/${rule.id}`, category: 'hygiene', severity: rule.severity, title: rule.title,
      summary: `${paths.length} tracked file${paths.length > 1 ? 's match' : ' matches'} this pattern.`,
      why: rule.why,
      actions: ['Stop tracking the files (they stay on disk).', 'Add a matching pattern to .gitignore.'],
      commands: dirs.slice(0, 5).map((d) => `git rm -r --cached ${shq(d)}`),
      locations: paths.map((path) => ({ path })), count: paths.length, references: [REFS.gitignore],
    }));
  }

  for (const f of large) {
    const severity = f.size > LARGE_FILE_BLOCK ? 'high' : f.size > LARGE_FILE_HIGH ? 'medium' : 'low';
    ctx.add(makeFinding({
      ruleId: 'large-file', category: 'hygiene', severity, title: 'Large tracked file',
      summary: `${f.path} is ${fmtSize(f.size)}.${f.size > LARGE_FILE_BLOCK ? ' GitHub rejects files over 100 MB.' : ''}`,
      why: 'Large files slow every clone forever and are often generated data, datasets or archives that were not meant to be shared.',
      actions: ['Remove the file or move it to Git LFS or a release asset.', 'If it was committed earlier, it also stays in history until history is rewritten.'],
      locations: [{ path: f.path, note: fmtSize(f.size) }], references: [REFS.largeFiles], key: f.path,
    }));
  }

  if (personal.count) {
    ctx.add(makeFinding({
      ruleId: 'personal-path', category: 'privacy', severity: 'medium', confidence: 'medium',
      title: 'Absolute paths into a personal home directory',
      summary: `${personal.count} line${personal.count > 1 ? 's reference' : ' references'} a home folder (${personal.users.size} distinct user name${personal.users.size > 1 ? 's' : ''}, masked in this report).`,
      why: 'Home-directory paths reveal your OS user name (often your real name), folder structure and tooling, and break the project for everyone else.',
      actions: ['Replace absolute paths with paths relative to the project, `~`, or an environment variable.', 'Regenerate any build output or config that captured your local path.'],
      locations: personal.locations, count: personal.count, evidence: personal.evidence,
    }));
  }
  if (markers.count) {
    ctx.add(makeFinding({
      ruleId: 'internal-marker', category: 'privacy', severity: 'medium', confidence: 'medium',
      title: 'Confidentiality markers in content',
      summary: `${markers.count} line${markers.count > 1 ? 's contain' : ' contains'} phrases such as "internal use only" or "do not distribute".`, // prepublic:allow
      why: 'These markers suggest the material was not cleared for public release. Publishing it may breach an agreement or policy.',
      actions: ['Confirm you have the right to publish this material, or remove it.'],
      locations: markers.locations, count: markers.count, evidence: markers.evidence,
    }));
  }
  if (network.count) {
    ctx.add(makeFinding({
      ruleId: 'internal-network', category: 'privacy', severity: 'low', confidence: 'low',
      title: 'Internal network references',
      summary: `${network.count} line${network.count > 1 ? 's mention' : ' mentions'} a ${[...network.kinds].join(' or ')}.`,
      why: 'Private addresses and internal hostnames map out infrastructure for an attacker. Often harmless in examples; worth a look.',
      actions: ['Replace real internal addresses with documentation ranges (e.g. 192.0.2.0/24) or example hostnames.'],
      locations: network.locations, count: network.count,
    }));
  }
}

function handleSensitive(ctx, rule, path, r) {
  let severity = rule.severity;
  let note = '';
  if (rule.contentCheck) {
    if (!r.content || !rule.contentCheck.test(r.content)) return; // config without credentials
    note = ' It contains authentication settings.';
  }
  if (rule.id === 'private-key-file' && r.content && !/PRIVATE KEY/.test(r.content)) {
    severity = 'low';
    note = ' No private key block was found inside; it may be a certificate or an unrelated file.';
  }
  ctx.add(makeFinding({
    ruleId: `file/${rule.id}`, category: 'files', severity, title: rule.title,
    summary: `${path} is tracked.${note}`,
    why: rule.why,
    actions: [
      'Stop tracking the file and add it to .gitignore.',
      'Treat any credential it contains as exposed if the file was ever pushed anywhere, and rotate it.',
      'Commit a sanitized template instead (for example `.env.example`).',
    ],
    commands: [`git rm --cached ${shq(path)}`],
    locations: [{ path }], references: [REFS.rotate], key: path,
  }));
}

function topDir(path, ruleId) {
  const m = path.match(/^(.*?(?:node_modules|bower_components|\.venv|venv|__pycache__|coverage|\.next|\.nuxt|\.idea|\.vs|\.gradle|\.pytest_cache|\.mypy_cache|\.nyc_output|\.turbo|\.parcel-cache|\.ruff_cache|\.pnpm-store))\//);
  if (m && ruleId !== 'os-metadata') return m[1];
  return path;
}

function clip(s, n = 160) {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

async function readTracked(root, path, maxBytes) {
  const abs = join(root, path);
  let st;
  try {
    st = await lstat(abs);
  } catch {
    return { path, missing: true };
  }
  if (st.isSymbolicLink()) {
    let outside = false;
    try {
      const target = await readlink(abs);
      const resolved = isAbsolute(target) ? target : resolve(abs, '..', target);
      const rel = relative(root, resolved);
      outside = isAbsolute(target) || rel.startsWith('..') || rel.startsWith(`..${sep}`);
    } catch { /* unreadable link */ }
    return { path, symlink: true, outside };
  }
  if (st.isDirectory()) return { path, directory: true };
  const out = { path, size: st.size };
  if (st.size > maxBytes) {
    out.tooLarge = true;
    return out;
  }
  const buf = await readFile(abs);
  if (isBinary(buf)) {
    out.binary = true;
    return out;
  }
  out.content = buf.toString('utf8');
  return out;
}
