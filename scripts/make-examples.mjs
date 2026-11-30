#!/usr/bin/env node
// Generates synthetic example repositories for demos and tests.
//
// Every "secret" below is fake and generated at runtime from a seeded PRNG.
// Token prefixes are split in the source on purpose so this file never
// contains a string that a secret scanner (or GitHub push protection) would
// flag. Usage: node scripts/make-examples.mjs <target-dir>

import { mkdirSync, writeFileSync, rmSync, existsSync, mkdtempSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Build fake credentials. Same seed → same values. */
export function fakeSecrets(seed = 42) {
  const r = rng(seed);
  const pick = (alphabet, n) => Array.from({ length: n }, () => alphabet[Math.floor(r() * alphabet.length)]).join('');
  return {
    awsKeyId: ['AK', 'IA'].join('') + pick(UPPER, 16),
    awsSecret: pick(ALNUM + '/+', 40),
    githubToken: ['gh', 'p_'].join('') + pick(ALNUM, 36),
    githubTokenOld: ['gh', 'p_'].join('') + pick(ALNUM, 36),
    stripeLive: ['sk', '_li', 've_'].join('') + pick(ALNUM, 28),
    slackToken: ['xo', 'xb-'].join('') + pick('0123456789', 12) + '-' + pick('0123456789', 13) + '-' + pick(ALNUM, 24),
    googleKey: ['AI', 'za'].join('') + pick(ALNUM + '_-', 35),
    dbPassword: pick(ALNUM, 18),
    npmToken: ['np', 'm_'].join('') + pick(ALNUM, 36),
    apiSecret: pick(ALNUM, 32),
    keyBody: Array.from({ length: 6 }, () => pick(ALNUM + '+/', 64)),
  };
}

const MIT = (holder) => `MIT License

Copyright (c) 2026 ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
`;

function makeGit(dir, emptyHooks) {
  let tick = 0;
  return (args, { email = '1001+demo@users.noreply.github.com', name = 'Demo Author' } = {}) => {
    tick++;
    const date = `2026-01-${String(1 + tick).padStart(2, '0')}T10:00:00Z`;
    return execFileSync('git', [
      '-c', `core.hooksPath=${emptyHooks}`, '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false',
      '-c', `user.name=${name}`, '-c', `user.email=${email}`, '-c', 'init.defaultBranch=main', ...args,
    ], { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_CONFIG_NOSYSTEM: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  };
}

function writeFiles(dir, files) {
  for (const [p, content] of Object.entries(files)) {
    const abs = join(dir, p);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
}

function commitAll(g, message, who) {
  g(['add', '-A']);
  g(['commit', '--no-verify', '-q', '-m', message], who);
}

/** A service that is clearly not ready: secrets, sensitive files, history leaks. */
function leakyService(dir, s, g) {
  const who = { email: 'jordan.doe@corp.example', name: 'Jordan Doe' };
  writeFiles(dir, {
    'package.json': JSON.stringify({ name: 'leaky-service', version: '0.3.0', license: 'MIT', scripts: { start: 'node src/server.js' } }, null, 2),
    'README.md': '# leaky-service\n\nInternal billing worker.\n',
    '.gitignore': 'node_modules/\n',
    'src/server.js': `const config = require('./config');\nconsole.log('listening', config.port);\n`,
    'secrets.json': JSON.stringify({ github: s.githubTokenOld }, null, 2),
  });
  commitAll(g, 'Initial import', who);

  // Remove the secrets file: it stays in history.
  rmSync(join(dir, 'secrets.json'));
  writeFiles(dir, {
    'src/config.js': [
      'module.exports = {',
      '  port: 8080,',
      `  aws: { accessKeyId: '${s.awsKeyId}', secretAccessKey: '${s.awsSecret}' },`,
      `  stripeKey: '${s.stripeLive}',`,
      `  database: 'postgres://billing:${s.dbPassword}@db.prod.corp.example:5432/billing',`,
      `  logDir: 'C:\\\\Users\\\\jordan.doe\\\\projects\\\\billing\\\\logs',`,
      '};',
      '',
    ].join('\n'),
    '.env': `SLACK_TOKEN=${s.slackToken}\nGOOGLE_MAPS_KEY=${s.googleKey}\nAPI_SECRET="${s.apiSecret}"\n`,
    'deploy/id_rsa': ['-----BEGIN OPENSSH PRIVATE KEY-----', ...s.keyBody, '-----END OPENSSH PRIVATE KEY-----', ''].join('\n'),
    'deploy/notes.md': '# Deploy notes\n\nCONFIDENTIAL - internal use only.\n\nSSH to 10.20.30.40 as deploy, see /home/jordan/keys/ for the key.\n',
    'logs/debug.log': 'GET /health 200\nGET /api/invoices 500 (stack in /Users/jordan/dev/billing/src/server.js:14)\n',
    '.DS_Store': Buffer.from([0, 0, 0, 1, 66, 117, 100, 49]),
  });
  commitAll(g, 'Add config and deploy notes', who);

  // A token that was committed and later replaced: history-only exposure.
  writeFiles(dir, { 'scripts/publish.sh': `#!/bin/sh\nNPM_TOKEN=${s.npmToken} npm publish\n` });
  commitAll(g, 'Add publish script', who);
  writeFiles(dir, { 'scripts/publish.sh': '#!/bin/sh\n# NPM_TOKEN comes from the CI secret store\nnpm publish\n' });
  commitAll(g, 'Read npm token from environment', who);
}

/** A library that is close: some docs/licensing gaps and personal data. */
function almostReady(dir, s, g) {
  const who = { email: 'sam.lee@example.org', name: 'Sam Lee' };
  writeFiles(dir, {
    'pyproject.toml': '[project]\nname = "almost-ready"\nversion = "1.0.0"\nlicense = "Apache-2.0"\n',
    'README.md': '# almost-ready\n\nA tiny library that formats durations for humans.\n\n## Install\n\n```\npip install almost-ready\n```\n\n## Usage\n\n```python\nfrom almost_ready import humanize\nhumanize(3600)  # "1 hour"\n```\n\n![Screenshot](docs/screenshot.png)\n\nSee the [changelog](CHANGELOG.md) for details. This README is intentionally a little longer so that the length heuristic is satisfied in the example repository.\n',
    'LICENSE': MIT('[fullname]').replace('2026', '[year]'),
    '.gitignore': '__pycache__/\n*.pyc\n.env\n',
    'almost_ready/__init__.py': 'def humanize(seconds):\n    return f"{seconds // 3600} hour"\n',
    'tests/test_humanize.py': 'from almost_ready import humanize\n\n\ndef test_hour():\n    assert humanize(3600) == "1 hour"\n',
    'docs/dev.md': '# Development\n\nRun `pytest` from /Users/samlee/code/almost-ready/ before sending a pull request.\n',
    'docs/example-config.yml': '# Example only\napi_key: "your_api_key_here"\npassword: "changeme"\n',
  });
  commitAll(g, 'First release', who);
}

/** A project that passes every automated check. */
function releaseReady(dir, s, g) {
  writeFiles(dir, {
    'package.json': JSON.stringify({ name: 'release-ready', version: '1.0.0', license: 'MIT', type: 'module', scripts: { test: 'node --test' } }, null, 2),
    'README.md': '# release-ready\n\nA small, well-documented utility that slugifies strings.\n\n## Installation\n\n```sh\nnpm install release-ready\n```\n\n## Usage\n\n```js\nimport { slugify } from "release-ready";\nslugify("Hello World"); // "hello-world"\n```\n\n## Contributing\n\nSee [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: see [SECURITY.md](SECURITY.md).\n\n## License\n\nMIT, see [LICENSE](LICENSE).\n',
    'LICENSE': MIT('Release Ready Contributors'),
    'CONTRIBUTING.md': '# Contributing\n\n1. Fork and clone.\n2. Run `npm test`.\n3. Open a pull request.\n',
    'SECURITY.md': '# Security policy\n\nPlease report vulnerabilities privately through GitHub security advisories.\n',
    'CODE_OF_CONDUCT.md': '# Code of conduct\n\nBe kind. We follow the Contributor Covenant 2.1.\n',
    'CHANGELOG.md': '# Changelog\n\n## 1.0.0\n\n- First release.\n',
    '.gitignore': 'node_modules/\n.env\n.env.*\n!.env.example\n*.log\n.DS_Store\ncoverage/\n',
    '.env.example': 'API_KEY=\n',
    '.github/workflows/ci.yml': 'name: CI\non: [push, pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n      - run: npm test\n',
    'src/index.js': 'export function slugify(s) {\n  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");\n}\n',
    'spec/slugify.spec.mjs': 'import { test } from "node:test";\nimport assert from "node:assert";\nimport { slugify } from "../src/index.js";\n\ntest("slugify", () => assert.equal(slugify("Hello World"), "hello-world"));\n',
  });
  commitAll(g, 'Release 1.0.0');
}

export const EXAMPLES = { 'leaky-service': leakyService, 'almost-ready': almostReady, 'release-ready': releaseReady };

/**
 * Create the example repositories under `target`. Existing example folders are
 * replaced. Returns { [name]: absolutePath }.
 */
export function createExamples(target, { seed = 42, only } = {}) {
  const root = resolve(target);
  mkdirSync(root, { recursive: true });
  const emptyHooks = mkdtempSync(join(tmpdir(), 'prepublic-hooks-'));
  const secrets = fakeSecrets(seed);
  const out = {};
  try {
    for (const [name, build] of Object.entries(EXAMPLES)) {
      if (only && !only.includes(name)) continue;
      const dir = join(root, name);
      if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      const g = makeGit(dir, emptyHooks);
      g(['init', '-q']);
      build(dir, secrets, g);
      out[name] = dir;
    }
  } finally {
    rmSync(emptyHooks, { recursive: true, force: true });
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2] || 'examples';
  const made = createExamples(target);
  for (const [name, dir] of Object.entries(made)) process.stdout.write(`created ${name}: ${dir}\n`);
  process.stdout.write('\nTry: npx prepublic examples/leaky-service\n');
}
