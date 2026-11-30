// Inspect Git history: everything ever committed on any ref becomes public.

import { git, gitText, gitLines } from '../git.js';
import { findSecretsInLine, redactLine, maskValue } from '../rules/secrets.js';
import { classifySensitive, LARGE_FILE_HIGH, LARGE_FILE_BLOCK } from '../rules/files.js';
import { isNoreplyEmail, maskEmail, maskPersonalPaths } from '../rules/personal.js';
import { makeFinding, shq, REFS, SEVERITY_RANK } from '../findings.js';
import { secretKey } from './worktree.js';

const short = (sha) => sha.slice(0, 7);
const MAX_COMMITS_LISTED = 10;

function unquotePath(p) {
  if (!p.startsWith('"')) return p;
  try { return JSON.parse(p.replace(/\\([0-7]{3})/g, (_, o) => `\\u00${parseInt(o, 8).toString(16).padStart(2, '0')}`)); } catch { return p.slice(1, -1); }
}

export async function scanHistory(ctx) {
  const { root, opts } = ctx;
  const cov = ctx.coverage.history;
  cov.enabled = true;

  cov.commits = Number((await gitText(['rev-list', '--all', '--count'], { cwd: root })).trim()) || 0;
  cov.refs = (await gitText(['for-each-ref', '--format=%(refname)'], { cwd: root })).split('\n').filter(Boolean).length;
  if (!cov.commits) return;

  await authorEmails(ctx);
  await historicalFiles(ctx);
  await largeBlobs(ctx);
  await patchSecrets(ctx, opts.maxHistoryBytes);
}

async function authorEmails(ctx) {
  const out = await gitText(['log', '--all', '--format=%ae%x00%ce'], { cwd: ctx.root });
  const emails = new Set();
  for (const line of out.split('\n')) {
    for (const e of line.split('\0')) if (e && e.includes('@')) emails.add(e.trim().toLowerCase());
  }
  const personal = [...emails].filter((e) => !isNoreplyEmail(e));
  ctx.coverage.history.authorEmails = emails.size;
  if (!personal.length) return;
  ctx.add(makeFinding({
    ruleId: 'author-emails', category: 'privacy', severity: 'low', confidence: 'high',
    title: 'Commit author emails will become public',
    summary: `${personal.length} non-noreply email address${personal.length > 1 ? 'es appear' : ' appears'} in commit metadata (masked here): ${personal.slice(0, 4).map(maskEmail).join(', ')}${personal.length > 4 ? ', …' : ''}.`,
    why: 'Every commit carries an author and committer email. Once public they are harvested by spammers and link your identity to the project.',
    actions: [
      'Confirm each address is one you are comfortable publishing.',
      'Use a noreply address for future commits (`git config user.email <id>+<user>@users.noreply.github.com`).',
      'Existing commits keep their emails unless history is rewritten (for example with a git-filter-repo mailmap).',
    ],
    locations: personal.slice(0, 20).map((e) => ({ path: maskEmail(e), note: 'commit metadata' })), count: personal.length,
    references: [REFS.noreply],
  }));
}

async function historicalFiles(ctx) {
  const out = await gitText(['log', '--all', '--diff-filter=A', '--name-only', '--no-renames', '--format=%x01%H'], { cwd: ctx.root });
  let commit = '';
  const seen = new Map();
  for (const raw of out.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('\x01')) { commit = line.slice(1); continue; }
    const path = unquotePath(line);
    ctx.historyPaths.add(path);
    if (ctx.trackedSet.has(path) || ctx.isIgnoredPath(path)) continue;
    const rule = classifySensitive(path);
    if (!rule || rule.contentCheck) continue;
    if (!seen.has(path)) seen.set(path, { rule, commits: [] });
    seen.get(path).commits.push(commit);
  }
  for (const [path, { rule, commits }] of seen) {
    ctx.add(makeFinding({
      ruleId: `history-file/${rule.id}`, category: 'history', severity: SEVERITY_RANK[rule.severity] <= 1 ? rule.severity : 'medium',
      title: `${rule.title} in history`,
      summary: `${path} is no longer tracked, but it was committed in ${commits.length} commit${commits.length > 1 ? 's' : ''} and is still retrievable.`,
      why: `${rule.why} Deleting a file does not remove it from Git history; anyone can check out the old commit.`,
      actions: [
        'Rotate every credential the file contained.',
        'Rewrite history to purge the file before publishing, or publish a fresh repository without the old history.',
        'After a rewrite, re-run Prepublic and make sure all collaborators re-clone.',
      ],
      commands: [`git filter-repo --invert-paths --path ${shq(path)}`],
      locations: commits.slice(0, MAX_COMMITS_LISTED).map((c) => ({ path, commit: short(c) })), count: commits.length,
      references: [REFS.rotate, REFS.filterRepo], key: path,
    }));
  }
}

async function largeBlobs(ctx) {
  const objects = await gitText(['rev-list', '--objects', '--all'], { cwd: ctx.root, maxBytes: 64 * 1024 * 1024 });
  const pathBySha = new Map();
  const shas = [];
  for (const line of objects.split('\n')) {
    const sp = line.indexOf(' ');
    if (sp === -1) continue;
    const sha = line.slice(0, sp);
    pathBySha.set(sha, line.slice(sp + 1));
    shas.push(sha);
  }
  if (!shas.length) return;
  const { stdout } = await git(['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'], { cwd: ctx.root, input: `${shas.join('\n')}\n` });
  const big = [];
  for (const line of stdout.toString('utf8').split('\n')) {
    const [sha, type, size] = line.split(' ');
    if (type !== 'blob') continue;
    const n = Number(size);
    const path = pathBySha.get(sha);
    if (n >= LARGE_FILE_HIGH && path && !ctx.trackedSet.has(path)) big.push({ path, size: n });
  }
  for (const b of big.slice(0, 20)) {
    ctx.add(makeFinding({
      ruleId: 'history-large-blob', category: 'history', severity: b.size > LARGE_FILE_BLOCK ? 'high' : 'medium',
      title: 'Large file in history',
      summary: `${b.path} (${(b.size / 1024 / 1024).toFixed(1)} MB) is not in the current tree but remains in history.`,
      why: 'Hosting providers reject or warn on very large blobs, and every clone downloads them.',
      actions: ['Purge the file from history before publishing, or start from a fresh history.'],
      commands: [`git filter-repo --invert-paths --path ${shq(b.path)}`],
      locations: [{ path: b.path }], references: [REFS.largeFiles, REFS.filterRepo], key: b.path,
    }));
  }
}

async function patchSecrets(ctx, maxBytes) {
  const cov = ctx.coverage.history;
  const groups = new Map();
  let commit = '';
  let path = null;
  let inHunk = false;
  const touched = new Set();

  const result = await gitLines(
    ['log', '--all', '-p', '-U0', '--no-textconv', '--no-ext-diff', '--no-color', '--no-renames', '--format=%x01%H'],
    {
      cwd: ctx.root, maxBytes,
      onLine(line) {
        if (line.startsWith('\x01')) { commit = line.slice(1); touched.add(commit); path = null; inHunk = false; return; }
        if (line.startsWith('diff --git ')) { path = null; inHunk = false; return; }
        if (!inHunk) {
          if (line.startsWith('+++ ')) {
            const p = line.slice(4).replace(/\t$/, '');
            path = p === '/dev/null' ? null : unquotePath(p).replace(/^b\//, '');
          } else if (line.startsWith('@@')) {
            inHunk = true;
          }
          return;
        }
        if (line.startsWith('@@')) return;
        if (!path || line[0] !== '+') return;
        if (ctx.isIgnoredPath(path)) return;
        const content = line.slice(1);
        const hits = findSecretsInLine(content, { path });
        if (!hits.length) return;
        for (const h of hits) {
          const sk = secretKey(h.rule.id, h.value);
          const wt = ctx.worktreeSecrets.get(sk);
          if (wt) {
            wt.historyCommits = wt.historyCommits || new Set();
            wt.historyCommits.add(commit);
            continue;
          }
          const key = `${h.rule.id}|${path}`;
          let g = groups.get(key);
          if (!g) {
            g = { rule: h.rule, path, severity: h.severity, confidence: h.confidence, commits: [], evidence: [], previews: new Set(), values: new Set() };
            groups.set(key, g);
          }
          if (SEVERITY_RANK[h.severity] < SEVERITY_RANK[g.severity]) g.severity = h.severity;
          if (!g.commits.includes(commit)) g.commits.push(commit);
          g.values.add(sk);
          g.previews.add(maskValue(h.rule, h.value));
          if (ctx.opts.snippets && g.evidence.length < 3) g.evidence.push(`${short(commit)}: ${maskPersonalPaths(redactLine(content, hits))}`);
        }
      },
    },
  );
  cov.patchBytes = result.bytes;
  cov.truncated = result.truncated;
  cov.commitsScanned = touched.size;

  // Annotate working-tree findings whose value is also in history.
  for (const g of new Set(ctx.worktreeSecrets.values())) {
    if (!g.historyCommits || !g.finding) continue;
    const n = g.historyCommits.size;
    g.finding.summary += ` The same value is already in ${n} commit${n > 1 ? 's' : ''} of history, so removing it from the file will not un-publish it.`;
    g.finding.inHistory = true;
    g.finding.commands = [`git log --all --oneline -- ${shq(g.path)}`];
    g.finding.actions.push('Because the value is in history, purge it with git-filter-repo or publish a fresh repository after rotating it.');
    g.finding.references.push(REFS.filterRepo);
  }

  for (const g of groups.values()) {
    const n = g.commits.length;
    ctx.add(makeFinding({
      ruleId: `history-secret/${g.rule.id}`, category: 'history', severity: g.severity, confidence: g.confidence,
      title: `${g.rule.title} in history`,
      summary: `${g.values.size} value${g.values.size > 1 ? 's' : ''} (${[...g.previews].slice(0, 2).join(', ')}) added to ${g.path} in ${n} commit${n > 1 ? 's' : ''}; not present in the current files.`,
      why: 'The credential was removed from the current files, but Git keeps every past version. Publishing the repository publishes the secret.',
      actions: [
        'Assume the credential is compromised: revoke or rotate it at the provider.',
        'Then either rewrite history to remove it or publish a fresh repository without the old history.',
        'Rewriting history is not enough on its own: forks, clones and caches may already hold a copy.',
      ],
      commands: [`git filter-repo --replace-text <file-with-the-secret-to-replace>   # see git-filter-repo docs`],
      locations: g.commits.slice(0, MAX_COMMITS_LISTED).map((c) => ({ path: g.path, commit: short(c) })), count: n,
      evidence: g.evidence, references: [REFS.rotate, REFS.filterRepo], key: `${g.rule.id}|${g.path}`,
    }));
  }
}
