// Project-level readiness: ignore rules, documentation, licensing, tests,
// untracked files and repository configuration.

import { readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { git, gitText } from '../git.js';
import { classifySensitive } from '../rules/files.js';
import { makeFinding, shq, REFS } from '../findings.js';

const findRoot = (tracked, re) => tracked.find((p) => re.test(p));
const read = (root, p) => readFile(join(root, p), 'utf8').catch(() => '');

export async function scanProject(ctx) {
  const { tracked } = ctx;
  const facts = {
    ecosystems: detectEcosystems(tracked),
    readme: findRoot(tracked, /^(readme)(\.(md|markdown|rst|txt|adoc|org))?$/i) || null,
    license: findRoot(tracked, /^(licen[cs]e|copying|unlicense)(\.(md|txt|rst))?$/i) || null,
    contributing: findRoot(tracked, /^(\.github\/|docs\/)?contributing(\.(md|rst|txt))?$/i) || null,
    security: findRoot(tracked, /^(\.github\/|docs\/)?security(\.(md|rst|txt))?$/i) || null,
    codeOfConduct: findRoot(tracked, /^(\.github\/|docs\/)?code[_-]of[_-]conduct(\.(md|rst|txt))?$/i) || null,
    changelog: findRoot(tracked, /^(changelog|changes|history|releases?)(\.(md|rst|txt))?$/i) || null,
    gitignore: tracked.includes('.gitignore') ? '.gitignore' : null,
    tests: tracked.filter(isTestPath).length,
    ci: findRoot(tracked, /^(\.github\/workflows\/.+\.ya?ml|\.gitlab-ci\.yml|\.circleci\/config\.yml|azure-pipelines\.yml|Jenkinsfile|\.travis\.yml|bitbucket-pipelines\.yml|\.woodpecker\.ya?ml|\.forgejo\/workflows\/.+)$/i) || null,
    licenseId: null,
  };
  ctx.facts = facts;

  await checkGitignore(ctx);
  await checkReadme(ctx);
  await checkLicense(ctx);
  checkCommunityFiles(ctx);
  await checkUntracked(ctx);
  await checkConfigCredentials(ctx);
}

function detectEcosystems(tracked) {
  const has = (re) => tracked.some((p) => re.test(p));
  const eco = [];
  if (has(/(^|\/)package\.json$/)) eco.push('node');
  if (has(/(^|\/)(pyproject\.toml|setup\.py|requirements[^/]*\.txt|Pipfile)$/) || has(/\.py$/)) eco.push('python');
  if (has(/(^|\/)Cargo\.toml$/)) eco.push('rust');
  if (has(/(^|\/)go\.mod$/)) eco.push('go');
  if (has(/(^|\/)(pom\.xml|build\.gradle(\.kts)?)$/)) eco.push('java');
  if (has(/\.(csproj|sln)$/)) eco.push('dotnet');
  if (has(/(^|\/)composer\.json$/)) eco.push('php');
  if (has(/(^|\/)Gemfile$/)) eco.push('ruby');
  if (has(/\.tf$/)) eco.push('terraform');
  return eco;
}

export function isTestPath(p) {
  return /(^|\/)(tests?|__tests__|spec|specs)\//i.test(p)
    || /\.(test|spec)\.[cm]?[jt]sx?$/i.test(p)
    || /(^|\/)test_[^/]+\.py$/i.test(p) || /_test\.(py|go|rb|exs?)$/i.test(p)
    || /(Test|Tests|IT)\.(java|kt|cs|scala)$/.test(p) || /_spec\.rb$/.test(p);
}

const PROBES = {
  common: [['.env', 'environment files (.env)'], ['.DS_Store', 'macOS metadata (.DS_Store)'], ['debug.log', 'log files (*.log)']],
  node: [['node_modules/x', 'node_modules/'], ['npm-debug.log', 'npm debug logs']],
  python: [['__pycache__/x.pyc', '__pycache__/'], ['.venv/x', 'virtualenvs (.venv/)']],
  rust: [['target/x', 'target/']],
  go: [['x.test', 'Go test binaries (*.test)']],
  java: [['x.class', 'compiled classes (*.class)']],
  dotnet: [['bin/x', 'bin/'], ['obj/x', 'obj/']],
  php: [['vendor/x', 'vendor/']],
  terraform: [['.terraform/x', '.terraform/'], ['terraform.tfstate', 'Terraform state (*.tfstate)']],
};

async function checkGitignore(ctx) {
  const { root, facts } = ctx;
  if (!facts.gitignore) {
    ctx.add(makeFinding({
      ruleId: 'gitignore-missing', category: 'hygiene', severity: 'medium', title: 'No .gitignore file',
      summary: 'The repository has no root .gitignore, so local secrets, logs and build output are one `git add .` away from being published.',
      why: 'Contributors will run the project locally and generate files you never intended to share.',
      actions: [`Add a .gitignore for your stack${facts.ecosystems.length ? ` (${facts.ecosystems.join(', ')})` : ''}, including \`.env\` and log files.`],
      references: [REFS.gitignore],
    }));
  }
  const probes = [...PROBES.common, ...facts.ecosystems.flatMap((e) => PROBES[e] || [])];
  // check-ignore --no-index evaluates rules for hypothetical paths without touching the index.
  const { stdout } = await git(['check-ignore', '--no-index', '-v', '-n', '--stdin'], {
    cwd: root, input: `${probes.map(([p]) => p).join('\n')}\n`, allowFailure: true,
  });
  const missing = [];
  const globalOnly = [];
  for (const line of stdout.toString('utf8').split('\n')) {
    if (!line.trim()) continue;
    const tab = line.lastIndexOf('\t');
    const m = line.slice(0, tab).match(/^(.*):(\d+):(.*)$/);
    const source = m ? m[1] : '';
    const negated = m ? m[3].startsWith('!') : false;
    const path = line.slice(tab + 1);
    const probe = probes.find(([p]) => p === path);
    if (!probe) continue;
    if (!source || negated) missing.push(probe[1]);
    else if (!isRepoIgnoreSource(source)) globalOnly.push(probe[1]);
  }
  if (facts.gitignore && missing.length) {
    ctx.add(makeFinding({
      ruleId: 'gitignore-gaps', category: 'hygiene', severity: missing.some((m) => m.startsWith('environment')) ? 'medium' : 'low',
      title: '.gitignore misses common patterns',
      summary: `Not ignored: ${missing.join(', ')}.`,
      why: 'Without these rules a contributor (or you, later) can accidentally commit credentials or generated files.',
      actions: [`Add to .gitignore: ${missing.join(', ')}.`],
      references: [REFS.gitignore],
    }));
  }
  if (globalOnly.length) {
    ctx.add(makeFinding({
      ruleId: 'gitignore-global-only', category: 'hygiene', severity: 'low',
      title: 'Some files are ignored only by your personal Git config',
      summary: `Ignored on this machine but not by the repository: ${globalOnly.join(', ')}.`,
      why: 'Your global excludes do not travel with the repository. Contributors will not be protected by them.',
      actions: ['Copy those patterns into the repository .gitignore.'],
    }));
  }
}

function isRepoIgnoreSource(source) {
  const s = source.replace(/\\/g, '/');
  return s === '.gitignore' || s.endsWith('/.gitignore') && !s.startsWith('/') && !/^[A-Za-z]:\//.test(s);
}

async function checkReadme(ctx) {
  const { root, facts, trackedSet } = ctx;
  if (!facts.readme) {
    ctx.add(makeFinding({
      ruleId: 'readme-missing', category: 'docs', severity: 'medium', title: 'No README',
      summary: 'Visitors will land on a file list with no explanation.',
      why: 'The README is the landing page of a public repository: what it is, how to install it, how to use it.',
      actions: ['Add a README.md with a one-line description, installation, usage and license sections.'],
    }));
    return;
  }
  const text = await read(root, facts.readme);
  const plain = text.replace(/<!--[\s\S]*?-->/g, '').trim();
  facts.readmeLength = plain.length;
  const problems = [];
  if (plain.length < 250) problems.push(`it is very short (${plain.length} characters)`);
  const lower = plain.toLowerCase();
  if (!/(install|getting started|quick ?start|setup|usage|how to)/.test(lower)) problems.push('there is no installation or usage section');
  if (/lorem ipsum|todo: ?write|coming soon|\[project name\]|your project name/i.test(plain)) problems.push('it still contains placeholder text');
  if (problems.length) {
    ctx.add(makeFinding({
      ruleId: 'readme-thin', category: 'docs', severity: 'low', title: 'README needs work before launch',
      summary: `${facts.readme}: ${problems.join('; ')}.`,
      why: 'First-time visitors decide within seconds whether a project is usable. A thin README reads as unfinished.',
      actions: ['Explain what the project does, who it is for, how to install and run it, and its license.'],
      locations: [{ path: facts.readme }],
    }));
  }
  // Broken relative links and images.
  const broken = [];
  const dir = posix.dirname(facts.readme);
  for (const m of plain.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[1];
    if (/^([a-z][a-z0-9+.-]*:|#|\/\/|mailto:)/i.test(target)) continue;
    const clean = decodeURIComponent(target.split('#')[0].split('?')[0]);
    if (!clean) continue;
    const resolved = posix.normalize(posix.join(dir === '.' ? '' : dir, clean)).replace(/^\.\//, '').replace(/\/$/, '');
    if (trackedSet.has(resolved) || ctx.tracked.some((p) => p.startsWith(`${resolved}/`))) continue;
    broken.push(clean);
  }
  if (broken.length) {
    ctx.add(makeFinding({
      ruleId: 'readme-broken-links', category: 'docs', severity: 'low', title: 'README links to files that are not tracked',
      summary: `${broken.length} relative link${broken.length > 1 ? 's' : ''} point to missing or untracked files: ${broken.slice(0, 5).join(', ')}.`,
      why: 'Links that work on your machine (untracked screenshots, local docs) will be broken for everyone else.',
      actions: ['Commit the referenced files or fix the links.'],
      locations: [{ path: facts.readme }],
    }));
  }
}

const LICENSES = [
  ['AGPL-3.0', /GNU AFFERO GENERAL PUBLIC LICENSE/i],
  ['LGPL-3.0', /GNU LESSER GENERAL PUBLIC LICENSE[\s\S]{0,200}Version 3/i],
  ['LGPL-2.1', /GNU LESSER GENERAL PUBLIC LICENSE[\s\S]{0,200}Version 2\.1/i],
  ['GPL-3.0', /GNU GENERAL PUBLIC LICENSE[\s\S]{0,200}Version 3/i],
  ['GPL-2.0', /GNU GENERAL PUBLIC LICENSE[\s\S]{0,200}Version 2/i],
  ['Apache-2.0', /Apache License[\s\S]{0,100}Version 2\.0/i],
  ['MPL-2.0', /Mozilla Public License,? (Version|v\.?) ?2\.0/i],
  ['BSL-1.0', /Boost Software License/i],
  ['Unlicense', /This is free and unencumbered software released into the public domain/i],
  ['BSD-3-Clause', /Redistribution and use in source and binary forms[\s\S]*Neither the name/i],
  ['BSD-2-Clause', /Redistribution and use in source and binary forms/i],
  ['ISC', /Permission to use, copy, modify, and\/or distribute this software for any purpose/i],
  ['MIT', /Permission is hereby granted, free of charge, to any person obtaining a copy/i],
  ['CC0-1.0', /CC0 1\.0 Universal/i],
];

async function checkLicense(ctx) {
  const { root, facts } = ctx;
  if (!facts.license) {
    ctx.add(makeFinding({
      ruleId: 'license-missing', category: 'docs', severity: 'medium', title: 'No license',
      summary: 'Without a license, nobody may legally use, copy, modify or distribute the code, even when it is public.',
      why: 'Default copyright applies to unlicensed code. Companies and serious contributors will not touch it.',
      actions: ['Choose a license (MIT, Apache-2.0 and GPL-3.0 are common) and add it as LICENSE in the repository root.', 'Declare the same license in your package manifest.'],
      references: [REFS.license],
    }));
    return;
  }
  const text = await read(root, facts.license);
  const id = LICENSES.find(([, re]) => re.test(text))?.[0] || null;
  facts.licenseId = id;
  if (!id) {
    ctx.add(makeFinding({
      ruleId: 'license-unrecognized', category: 'docs', severity: 'low', title: 'License text not recognised',
      summary: `${facts.license} does not match a common open-source license text.`,
      why: 'Custom or modified licenses make adoption harder and are easy to get wrong. This may be intentional.',
      actions: ['Prefer an unmodified OSI-approved license text, or have a custom license reviewed.'],
      locations: [{ path: facts.license }], references: [REFS.license],
    }));
  }
  if (/\[(year|yyyy|fullname|name of copyright owner|copyright holders?)\]|<(year|copyright holders?|name of author)>|\{\{\s*(year|author)/i.test(text)) {
    ctx.add(makeFinding({
      ruleId: 'license-placeholder', category: 'docs', severity: 'medium', title: 'License still contains template placeholders',
      summary: `${facts.license} contains unfilled fields such as [year] or [fullname].`,
      why: 'An incomplete copyright line weakens the notice and looks unfinished.',
      actions: ['Fill in the year and the copyright holder.'],
      locations: [{ path: facts.license }],
    }));
  }
  // Manifest consistency (package.json, pyproject, Cargo.toml).
  const declared = [];
  if (ctx.trackedSet.has('package.json')) {
    try { const pkg = JSON.parse(await read(root, 'package.json')); if (typeof pkg.license === 'string') declared.push(['package.json', pkg.license]); } catch { /* ignore */ }
  }
  for (const f of ['pyproject.toml', 'Cargo.toml']) {
    if (!ctx.trackedSet.has(f)) continue;
    const m = (await read(root, f)).match(/^\s*license\s*=\s*(?:\{\s*text\s*=\s*)?["']([^"']+)["']/m);
    if (m) declared.push([f, m[1]]);
  }
  const norm = (s) => s.toUpperCase().replace(/[^A-Z0-9.]/g, '').replace(/LICENSE$/, '');
  for (const [file, lic] of declared) {
    if (id && !norm(lic).includes(norm(id).replace(/CLAUSE$/, '')) && !/SEE LICENSE/i.test(lic)) {
      ctx.add(makeFinding({
        ruleId: 'license-mismatch', category: 'docs', severity: 'medium', title: 'Manifest license differs from LICENSE file',
        summary: `${file} declares "${lic}" but ${facts.license} looks like ${id}.`,
        why: 'Package registries display the manifest value. Conflicting declarations create legal ambiguity.',
        actions: ['Make the manifest and the LICENSE file agree.'],
        locations: [{ path: file }, { path: facts.license }], key: file,
      }));
    }
  }
}

function checkCommunityFiles(ctx) {
  const { facts } = ctx;
  if (!facts.contributing) {
    ctx.add(makeFinding({
      ruleId: 'contributing-missing', category: 'docs', severity: 'low', title: 'No contribution guidelines',
      summary: 'There is no CONTRIBUTING file explaining how to report issues or submit changes.',
      why: 'Clear guidelines get you better issues and pull requests and fewer repeated questions.',
      actions: ['Add CONTRIBUTING.md with setup, test and pull-request instructions.'], references: [REFS.contributing],
    }));
  }
  if (!facts.security) {
    ctx.add(makeFinding({
      ruleId: 'security-policy-missing', category: 'docs', severity: 'low', title: 'No security policy',
      summary: 'There is no SECURITY.md telling people how to report vulnerabilities privately.',
      why: 'Without a private channel, vulnerabilities get reported in public issues.',
      actions: ['Add SECURITY.md with a private contact or enable GitHub private vulnerability reporting.'], references: [REFS.security],
    }));
  }
  if (!facts.tests) {
    ctx.add(makeFinding({
      ruleId: 'tests-missing', category: 'docs', severity: 'low', title: 'No automated tests found',
      summary: 'No test files or test directories were detected.',
      why: 'Tests signal quality to adopters and let contributors change code safely.',
      actions: ['Add at least a smoke test suite and document how to run it.'],
    }));
  }
  if (!facts.ci) {
    ctx.add(makeFinding({
      ruleId: 'ci-missing', category: 'docs', severity: 'info', title: 'No continuous integration configuration',
      summary: 'No CI workflow (GitHub Actions, GitLab CI, …) was found.',
      why: 'CI runs your tests on every pull request from contributors.',
      actions: ['Add a minimal workflow that installs dependencies and runs the tests.'],
    }));
  }
  if (!facts.codeOfConduct) {
    ctx.add(makeFinding({
      ruleId: 'code-of-conduct-missing', category: 'docs', severity: 'info', title: 'No code of conduct',
      summary: 'Optional, but expected by many communities and required by some foundations.',
      why: 'A code of conduct sets expectations for behaviour in issues and discussions.',
      actions: ['Consider adopting the Contributor Covenant.'],
    }));
  }
}

async function checkUntracked(ctx) {
  const { untracked } = ctx;
  const risky = untracked.map((p) => [p, classifySensitive(p)]).filter(([p, r]) => r && !ctx.isIgnoredPath(p));
  if (risky.length) {
    ctx.add(makeFinding({
      ruleId: 'untracked-sensitive', category: 'files', severity: 'medium',
      title: 'Sensitive files are not ignored',
      summary: `${risky.length} untracked file${risky.length > 1 ? 's' : ''} that look sensitive are not covered by .gitignore. They are not published yet, but \`git add .\` would publish them.`,
      why: 'Accidental `git add -A` is the most common way secrets reach a public repository.',
      actions: ['Add these paths (or their patterns) to .gitignore.'],
      locations: risky.map(([path, r]) => ({ path, note: r.title })), count: risky.length,
    }));
  }
  ctx.coverage.worktree.untracked = untracked.length;
  if (ctx.modified.length) {
    ctx.add(makeFinding({
      ruleId: 'uncommitted-changes', category: 'hygiene', severity: 'info', title: 'Uncommitted changes',
      summary: `${ctx.modified.length} tracked file${ctx.modified.length > 1 ? 's have' : ' has'} local modifications. Prepublic scanned the working-tree versions; re-run after committing.`,
      why: 'What you publish is what is committed, not what is on disk.',
      actions: ['Commit or discard the changes, then re-run Prepublic.'],
      locations: ctx.modified.slice(0, 20).map((path) => ({ path })), count: ctx.modified.length,
    }));
  }
}

const CRED_URL = /^([a-z][a-z0-9+.-]*:\/\/)([^/@\s]+)@/i;
const maskUrl = (u) => u.replace(CRED_URL, '$1•••@').replace(/([?&](?:token|access_token|key)=)[^&\s]+/gi, '$1•••');

async function checkConfigCredentials(ctx) {
  const { root } = ctx;
  if (ctx.trackedSet.has('.gitmodules')) {
    const text = await read(root, '.gitmodules');
    const bad = [...text.matchAll(/url\s*=\s*(\S+)/g)].map((m) => m[1]).filter((u) => CRED_URL.test(u) && /:[^/@]+@/.test(u.replace(/^[a-z+]+:\/\//i, '')));
    if (bad.length) {
      ctx.add(makeFinding({
        ruleId: 'submodule-credentials', category: 'secrets', severity: 'critical', title: 'Credentials in submodule URL',
        summary: `.gitmodules contains ${bad.length} URL${bad.length > 1 ? 's' : ''} with embedded credentials (${bad.map(maskUrl).join(', ')}).`,
        why: '.gitmodules is published with the repository; the embedded token is readable by everyone.',
        actions: ['Rotate the token.', 'Use a plain HTTPS or SSH URL and let a credential helper supply authentication.'],
        locations: [{ path: '.gitmodules' }], references: [REFS.rotate],
      }));
    }
  }
  const remotes = await gitText(['config', '--get-regexp', '^remote\\..*\\.url$'], { cwd: root }).catch(() => '');
  const withCreds = remotes.split('\n').map((l) => l.split(' ')).filter(([, u]) => u && CRED_URL.test(u) && /:[^/@]+@/.test(u.replace(/^[a-z+]+:\/\//i, '')));
  if (withCreds.length) {
    ctx.add(makeFinding({
      ruleId: 'remote-credentials', category: 'secrets', severity: 'medium', title: 'Token stored in a Git remote URL',
      summary: `${withCreds.map(([k, u]) => `${k.replace(/^remote\.|\.url$/g, '')} → ${maskUrl(u)}`).join(', ')}. Local .git/config is not published, but the token sits in plain text and is easy to leak in logs or screenshots.`,
      why: 'Plain-text tokens in remote URLs show up in terminal output, CI logs and support requests.',
      actions: ['Rotate the token.', 'Reset the URL without credentials and use a credential helper.'],
      commands: withCreds.map(([k, u]) => `git remote set-url ${k.replace(/^remote\.|\.url$/g, '')} ${shq(u.replace(CRED_URL, '$1'))}`),
    }));
  }
}
