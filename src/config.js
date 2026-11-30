import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const CONFIG_FILE = '.prepublic.json';

/** Convert a gitignore-style glob (`*`, `**`, `?`) into a RegExp. */
export function globToRegExp(glob) {
  let g = glob.trim().replace(/\\/g, '/');
  const anchored = g.startsWith('/');
  if (anchored) g = g.slice(1);
  if (g.endsWith('/')) g += '**';
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        const slash = g[i + 2] === '/';
        re += slash ? '(?:.*/)?' : '.*';
        i += slash ? 2 : 1;
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  const prefix = anchored || g.includes('/') ? '^' : '^(?:.*/)?';
  return new RegExp(`${prefix}${re}$`);
}

/**
 * Load optional `.prepublic.json` from the repository root. Invalid files are
 * reported, never fatal.
 */
export async function loadConfig(root) {
  const config = { ignorePaths: [], ignoreRules: [], source: null, error: null };
  let raw;
  try {
    raw = await readFile(join(root, CONFIG_FILE), 'utf8');
  } catch {
    return config;
  }
  config.source = CONFIG_FILE;
  try {
    const data = JSON.parse(raw);
    if (Array.isArray(data.ignorePaths)) config.ignorePaths = data.ignorePaths.filter((s) => typeof s === 'string' && s.trim());
    if (Array.isArray(data.ignoreRules)) config.ignoreRules = data.ignoreRules.filter((s) => typeof s === 'string');
  } catch (err) {
    config.error = `Could not parse ${CONFIG_FILE}: ${err.message}`;
  }
  return config;
}

export function makePathFilter(globs) {
  const res = globs.map(globToRegExp);
  return (path) => res.some((re) => re.test(path));
}
