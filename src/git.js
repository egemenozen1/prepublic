// Hardened, read-only Git invocation.
//
// Prepublic is often pointed at repositories the user has not audited yet, so
// every Git call disables repository-configurable code execution paths that
// read-only commands could otherwise trigger (fsmonitor hooks, textconv and
// external diff drivers, pagers, signature verification) and never takes
// optional locks, so the index is not rewritten.

import { spawn } from 'node:child_process';

const HARDENING = [
  '-c', 'core.fsmonitor=false',
  '-c', 'core.untrackedCache=false',
  '-c', 'core.pager=cat',
  '-c', 'core.quotePath=false',
  '-c', 'color.ui=false',
  '-c', 'log.showSignature=false',
  '-c', 'protocol.allow=never',
  '-c', 'i18n.logOutputEncoding=UTF-8',
];

function gitEnv() {
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_EXTERNAL_DIFF', 'GIT_PAGER', 'GIT_CEILING_DIRECTORIES']) {
    delete env[key];
  }
  env.GIT_OPTIONAL_LOCKS = '0';
  env.GIT_TERMINAL_PROMPT = '0';
  env.GIT_PAGER = 'cat';
  env.PAGER = 'cat';
  env.LC_ALL = 'C';
  return env;
}

export class GitError extends Error {
  constructor(message, { code, stderr } = {}) {
    super(message);
    this.name = 'GitError';
    this.code = code;
    this.stderr = stderr;
  }
}

/**
 * Run git and collect stdout as a Buffer.
 * @param {string[]} args
 * @param {{cwd: string, input?: string|Buffer, allowFailure?: boolean, maxBytes?: number}} opts
 */
export function git(args, { cwd, input, allowFailure = false, maxBytes = 256 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn('git', [...HARDENING, ...args], { cwd, env: gitEnv(), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (err) {
      reject(new GitError(`Unable to start git: ${err.message}`));
      return;
    }
    const out = [];
    let outLen = 0;
    let err = '';
    let truncated = false;
    child.stdout.on('data', (chunk) => {
      if (truncated) return;
      outLen += chunk.length;
      if (outLen > maxBytes) {
        truncated = true;
        child.kill();
        return;
      }
      out.push(chunk);
    });
    child.stderr.on('data', (chunk) => {
      if (err.length < 8192) err += chunk.toString('utf8');
    });
    child.on('error', (e) => reject(new GitError(e.code === 'ENOENT' ? 'Git is not installed or not on PATH.' : `git failed: ${e.message}`)));
    child.on('close', (code) => {
      const stdout = Buffer.concat(out);
      if (code !== 0 && !truncated && !allowFailure) {
        reject(new GitError(`git ${args[0]} failed: ${err.trim() || `exit code ${code}`}`, { code, stderr: err }));
        return;
      }
      resolve({ stdout, code, stderr: err, truncated });
    });
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}

export async function gitText(args, opts) {
  const { stdout } = await git(args, opts);
  return stdout.toString('utf8');
}

export async function gitNulList(args, opts) {
  const text = await gitText(args, opts);
  return text.split('\0').filter(Boolean);
}

/**
 * Stream git stdout line by line. `onLine` may return false to stop early.
 * Resolves with { bytes, truncated }.
 */
export function gitLines(args, { cwd, maxBytes = Infinity, onLine }) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', [...HARDENING, ...args], { cwd, env: gitEnv(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let rest = '';
    let bytes = 0;
    let stopped = false;
    let truncated = false;
    let err = '';
    const decoder = new TextDecoder('utf-8');
    const stop = (isTruncation) => {
      if (stopped) return;
      stopped = true;
      truncated = isTruncation;
      child.stdout.removeAllListeners('data');
      child.kill();
    };
    child.stdout.on('data', (chunk) => {
      bytes += chunk.length;
      rest += decoder.decode(chunk, { stream: true });
      let idx;
      while ((idx = rest.indexOf('\n')) !== -1) {
        const line = rest.slice(0, idx);
        rest = rest.slice(idx + 1);
        if (onLine(line.endsWith('\r') ? line.slice(0, -1) : line) === false) {
          stop(false);
          return;
        }
      }
      if (bytes > maxBytes) stop(true);
    });
    child.stderr.on('data', (chunk) => {
      if (err.length < 8192) err += chunk.toString('utf8');
    });
    child.on('error', (e) => reject(new GitError(`git failed: ${e.message}`)));
    child.on('close', (code) => {
      if (!stopped && rest) onLine(rest);
      if (code !== 0 && !stopped) {
        reject(new GitError(`git ${args[0]} failed: ${err.trim() || `exit code ${code}`}`, { code, stderr: err }));
        return;
      }
      resolve({ bytes, truncated });
    });
  });
}

/** Resolve the repository root, or throw a friendly error. */
export async function resolveRepo(dir) {
  try {
    const top = (await gitText(['rev-parse', '--show-toplevel'], { cwd: dir })).trim();
    if (!top) throw new GitError('Not a Git repository.');
    return top;
  } catch (err) {
    const msg = String(err.stderr || err.message || '');
    if (/dubious ownership/i.test(msg)) {
      throw new GitError('Git refused this repository because it is owned by another user ("dubious ownership"). Review it, then mark it with `git config --global --add safe.directory <path>` if you trust it.');
    }
    if (/not a git repository/i.test(msg)) {
      throw new GitError('Not a Git repository. Go to your project folder (cd my-project) and run it there, or see an example first: npx prepublic --demo');
    }
    throw err;
  }
}
