// Turns findings into a short, ordered to-do list: what to do first, where, and
// the exact commands. Used by the terminal summary, the Markdown and JSON reports.

import { SEVERITY_RANK, shq } from './findings.js';
import { isLikelyFixturePath } from './rules/secrets.js';
import { isTestPath } from './checks/project.js';

// Where each kind of credential is replaced. Only pages that exist for every account.
const REPLACE_AT = {
  'aws-access-key-id': 'https://console.aws.amazon.com/iam/',
  'aws-secret-access-key': 'https://console.aws.amazon.com/iam/',
  'github-token': 'https://github.com/settings/tokens',
  'github-fine-grained-token': 'https://github.com/settings/tokens',
  'slack-token': 'https://api.slack.com/apps',
  'slack-webhook': 'https://api.slack.com/apps',
  'stripe-secret-key': 'https://dashboard.stripe.com/apikeys',
  'google-api-key': 'https://console.cloud.google.com/apis/credentials',
  'openai-api-key': 'https://platform.openai.com/api-keys',
  'npm-token': 'npmjs.com, Access Tokens',
  'pypi-token': 'https://pypi.org/manage/account/',
  'private-key': 'create a new key pair, remove the old key from every server',
  'connection-string-password': 'change the password on the server',
};

const MAX_ITEMS = 8;
const isLeak = (f) => ['secrets', 'history', 'files'].includes(f.category) && f.ruleId !== 'history-large-blob' && f.ruleId !== 'untracked-sensitive' && f.ruleId !== 'remote-credentials';
const isBlocker = (f) => SEVERITY_RANK[f.severity] <= SEVERITY_RANK.high;
const isFixture = (path) => isLikelyFixturePath(path) || isTestPath(path);
const uniq = (list) => [...new Set(list)];

/** "src/a.js:3, 9", "src/a.js in commit 1a2b3c4". */
export function whereOf(f) {
  const [first] = f.locations;
  if (!first) return '';
  if (first.commit && !first.line) return `${first.path} in commit ${first.commit}`;
  const lines = uniq(f.locations.filter((l) => l.path === first.path && l.line).map((l) => l.line));
  const others = uniq(f.locations.map((l) => l.path)).length - 1;
  return `${first.path}${lines.length ? `:${lines.slice(0, 3).join(', ')}${lines.length > 3 ? ', …' : ''}` : ''}${others > 0 ? ` and ${others} more file${others > 1 ? 's' : ''}` : ''}`;
}

const cap = (items) => (items.length > MAX_ITEMS ? [...items.slice(0, MAX_ITEMS), { label: `… and ${items.length - MAX_ITEMS} more in the report` }] : items);

/**
 * @returns {{id: string, title: string, note?: string, items: {label: string, where?: string, hint?: string, command?: string}[], commands: string[]}[]}
 */
export function buildNextSteps({ findings, repoName, hasCommits = true }) {
  const fixture = (f) => f.category === 'secrets' && f.locations.length > 0 && f.locations.every((l) => isFixture(l.path));
  const leaks = findings.filter((f) => isLeak(f) && isBlocker(f) && !fixture(f));
  const fixtures = findings.filter((f) => fixture(f) && SEVERITY_RANK[f.severity] <= SEVERITY_RANK.medium);
  const leakedFiles = uniq(leaks.filter((f) => f.category === 'files').map((f) => f.locations[0]?.path).filter(Boolean));
  const handled = new Set([...leaks, ...fixtures, ...findings.filter((f) => f.category === 'secrets' && leakedFiles.includes(f.locations[0]?.path))]);
  const steps = [];

  if (leaks.length) {
    // A private key is found by content and by file name: list it once.
    const byContent = new Set(leaks.filter((f) => f.category !== 'files').map((f) => f.locations[0]?.path));
    const credentials = leaks.filter((f) => f.category !== 'files' || !byContent.has(f.locations[0]?.path));
    steps.push({
      id: 'replace', title: 'Replace these credentials now',
      note: 'If this code was ever pushed or shared, treat them as stolen. Deleting them from the files is not enough.',
      items: cap(credentials.map((f) => ({
        label: f.title.replace(/ in history$/, ''), where: whereOf(f),
        hint: REPLACE_AT[f.ruleId.split('/')[1]] || (/file/.test(f.ruleId) || f.category === 'files' ? 'replace every secret inside this file' : 'create a new one at the provider, then disable the old one'),
      }))),
      commands: [],
    });

    const files = leakedFiles;
    const inCode = leaks.filter((f) => f.category === 'secrets' && !files.includes(f.locations[0]?.path));
    if (files.length || inCode.length) {
      const items = [];
      if (files.length) items.push({ label: 'Stop tracking these files (they stay on your disk) and add them to .gitignore', where: files.slice(0, 5).join(', ') + (files.length > 5 ? ', …' : ''), command: `git rm --cached -- ${files.slice(0, 20).map(shq).join(' ')}` });
      const lines = new Map();
      for (const f of inCode) for (const l of f.locations) if (l.path) lines.set(l.path, [...(lines.get(l.path) || []), l.line].filter(Boolean));
      for (const [path, ls] of lines) items.push({ label: 'Read the value from an environment variable instead', where: `${path}${ls.length ? `:${uniq(ls).sort((a, b) => a - b).slice(0, 6).join(', ')}` : ''}` });
      steps.push({ id: 'remove', title: 'Take them out of the files, then commit', items: cap(items), commands: [] });
    }

    if (hasCommits) {
      const copy = shq(`../${repoName}-public`);
      steps.push({
        id: 'history', title: 'Publish a copy without the old history',
        note: 'Old commits can still contain the secrets. Run these in the repository folder: they make a clean copy next to it and check the copy. Your own repository keeps its history.',
        items: [],
        commands: [
          'git branch -f public-main $(git commit-tree "HEAD^{tree}" -m "First public version")',
          `git clone --no-local --single-branch --branch public-main . ${copy}`,
          `npx prepublic ${copy}`,
        ],
      });
    }
  }

  if (fixtures.length) {
    const paths = uniq(fixtures.flatMap((f) => f.locations.map((l) => l.path)));
    const ignore = paths.length <= 5 ? paths : uniq(paths.map((p) => (p.includes('/') ? `${p.split('/')[0]}/**` : p)));
    steps.push({
      id: 'fixtures', title: 'Test and example files: are these secrets fake?',
      note: `If real, replace and remove them too. If fake, add this to .prepublic.json: ${JSON.stringify({ ignorePaths: ignore.slice(0, 5) })}`,
      items: cap(fixtures.map((f) => ({ label: f.title, where: whereOf(f) }))),
      commands: [],
    });
  }

  const review = findings.filter((f) => !handled.has(f) && SEVERITY_RANK[f.severity] <= SEVERITY_RANK.medium);
  if (review.length) {
    steps.push({
      id: 'review', title: 'Look at these and decide',
      items: cap(review.map((f) => ({ label: f.title, where: whereOf(f), hint: f.actions[0] }))),
      commands: [],
    });
  }
  return steps;
}
