import { mkdtempSync, rmSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createExamples, fakeSecrets } from '../scripts/make-examples.mjs';

export { fakeSecrets };

/** Create the synthetic example repositories in a fresh temp dir. */
export function setupExamples(t) {
  const dir = mkdtempSync(join(tmpdir(), 'prepublic-test-'));
  const repos = createExamples(dir);
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, repos };
}

/** Every raw fake secret value that must never appear in any output. */
export function rawSecretValues(seed = 42) {
  const s = fakeSecrets(seed);
  return [s.awsKeyId, s.awsSecret, s.githubToken, s.githubTokenOld, s.stripeLive, s.slackToken, s.googleKey, s.dbPassword, s.npmToken, s.apiSecret, ...s.keyBody];
}

/** Hash every file (including .git) so tests can prove a scan is read-only. */
export function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else out[relative(dir, p)] = `${st.mtimeMs}:${createHash('sha1').update(readFileSync(p)).digest('hex')}`;
    }
  };
  walk(dir);
  return out;
}

export function gitIn(dir, args) {
  return execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@users.noreply.github.com', '-c', 'commit.gpgsign=false', '-c', `core.hooksPath=${join(dir, '.no-hooks')}`, ...args], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
}
