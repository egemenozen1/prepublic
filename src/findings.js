import { createHash } from 'node:crypto';

export const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];
export const SEVERITY_RANK = Object.fromEntries(SEVERITIES.map((s, i) => [s, i]));

export const CATEGORIES = {
  secrets: { label: 'Secrets', blurb: 'Credentials and tokens in the files you are about to publish.' },
  history: { label: 'Git history', blurb: 'Everything ever committed becomes public with the repository.' },
  files: { label: 'Sensitive files', blurb: 'Files that usually should never be tracked.' },
  privacy: { label: 'Personal & internal data', blurb: 'Names, paths, emails and internal references.' },
  hygiene: { label: 'Repository hygiene', blurb: 'Clutter and configuration that look unprofessional or leak context.' },
  docs: { label: 'Docs & licensing', blurb: 'What users need before they can adopt your project.' },
};

export const MAX_LOCATIONS = 50;

/** Build a normalised finding. */
export function makeFinding({
  ruleId, category, severity, title, summary, why = '', actions = [], commands = [], locations = [], evidence = [],
  confidence = 'high', source = 'builtin', references = [], count, key,
}) {
  const id = createHash('sha1').update(`${ruleId}\0${key ?? locations[0]?.path ?? ''}`).digest('hex').slice(0, 10);
  return {
    id, ruleId, category, severity, confidence, source, title, summary, why, actions, commands,
    locations: locations.slice(0, MAX_LOCATIONS),
    totalLocations: count ?? locations.length,
    evidence: evidence.slice(0, 5),
    references,
  };
}

export function sortFindings(findings) {
  return [...findings].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || Object.keys(CATEGORIES).indexOf(a.category) - Object.keys(CATEGORIES).indexOf(b.category)
    || a.title.localeCompare(b.title));
}

/** Quote a path for a POSIX-ish shell command shown to the user. */
export function shq(path) {
  return /^[\w./@+-]+$/.test(path) ? path : `'${path.replace(/'/g, `'\\''`)}'`;
}

export const REFS = {
  rotate: { label: 'GitHub: Remove sensitive data from a repository', url: 'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository' },
  filterRepo: { label: 'git-filter-repo', url: 'https://github.com/newren/git-filter-repo' },
  gitignore: { label: 'github/gitignore templates', url: 'https://github.com/github/gitignore' },
  license: { label: 'Choose a License', url: 'https://choosealicense.com/' },
  noreply: { label: 'GitHub: Setting your commit email address', url: 'https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-email-preferences/setting-your-commit-email-address' },
  security: { label: 'GitHub: Adding a security policy', url: 'https://docs.github.com/en/code-security/getting-started/adding-a-security-policy-to-your-repository' },
  contributing: { label: 'GitHub: Setting guidelines for contributors', url: 'https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/setting-guidelines-for-repository-contributors' },
  largeFiles: { label: 'GitHub: About large files', url: 'https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github' },
  gitleaks: { label: 'Gitleaks', url: 'https://github.com/gitleaks/gitleaks' },
};
