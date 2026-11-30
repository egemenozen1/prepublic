// Personal and organisational data that tends to leak into source trees.

const GENERIC_USERS = new Set([
  'user', 'username', 'users', 'you', 'yourname', 'your-name', 'your_name', 'me', 'name', 'default', 'public', 'all users',
  'runner', 'runneradmin', 'vsts', 'vssadministrator', 'ubuntu', 'ec2-user', 'node', 'app', 'admin', 'administrator',
  'docker', 'circleci', 'travis', 'jenkins', 'build', 'builder', 'vagrant', 'pi', 'example', 'john', 'jane', 'foo', 'bar',
  'shared', 'guest', 'linuxbrew', 'runner-admin', 'codespace', 'gitpod', 'developer', 'dev', 'test', 'tester', 'someone',
  '<user>', '$user', '%username%', '{user}', '~', 'xxx', 'tim', 'joe',
]);

const PATH_PATTERNS = [
  // Windows: C:\Users\name\ or C:/Users/name/ (also escaped backslashes in JSON/strings)
  /\b[A-Za-z]:(?:\\\\|\\|\/)(?:Users|Documents and Settings)(?:\\\\|\\|\/)([^\\/\s"'<>|:*?`$%{}]{2,64})(?=\\|\/)/g,
  // macOS
  /(?<![\w.])\/Users\/([A-Za-z0-9._-]{2,64})(?=\/)/g,
  // Linux
  /(?<![\w.])\/home\/([A-Za-z0-9._-]{2,64})(?=\/)/g,
];

/** Mask a user name: keep the first character only. */
export const maskName = (name) => `${name.slice(0, 1)}•••`;

/**
 * Detect absolute paths into a personal home directory.
 * @returns {{index:number, length:number, user:string, masked:string}[]}
 */
export function findPersonalPaths(line) {
  if (line.length > 20000) return [];
  if (!/users|home|documents and settings/i.test(line)) return [];
  const hits = [];
  for (const re of PATH_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(line)) !== null) {
      const user = m[1];
      if (GENERIC_USERS.has(user.toLowerCase())) continue;
      if (/^[<{$%[]/.test(user) || /^x+$/i.test(user)) continue;
      hits.push({ index: m.index, length: m[0].length, user, masked: m[0].replace(user, maskName(user)) });
    }
  }
  return hits;
}

export function maskPersonalPaths(text) {
  let out = text;
  for (const h of findPersonalPaths(text).sort((a, b) => b.index - a.index)) {
    out = out.slice(0, h.index) + h.masked + out.slice(h.index + h.length);
  }
  return out;
}

export const INTERNAL_MARKERS = /\b(company confidential|strictly confidential|internal use only|internal only|do not distribute|not for distribution|not for public release|proprietary and confidential|confidential and proprietary)\b/i;

const PRIVATE_IP = /(?<![\d.])(10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?![\d.])/;
const INTERNAL_HOST = /\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:internal|corp|intranet|lan|localdomain)\b/i;

export function findInternalNetworkRef(line) {
  if (line.length > 20000) return null;
  const ip = line.match(PRIVATE_IP);
  if (ip) return { kind: 'private IP address', value: ip[1] };
  const host = line.match(INTERNAL_HOST);
  if (host && !/docker\.internal|cluster\.local|svc\.cluster/i.test(host[0])) return { kind: 'internal hostname', value: host[0] };
  return null;
}

const NOREPLY = /(noreply|no-reply)[.@]|users\.noreply\.github\.com$|@users\.noreply\.gitlab\.com$|@noreply\.codeberg\.org$|^(actions|github-actions|dependabot|renovate)\b/i;

export function isNoreplyEmail(email) {
  return NOREPLY.test(email) || /\[bot\]@/.test(email);
}

export function maskEmail(email) {
  const at = email.lastIndexOf('@');
  if (at < 1) return '•••';
  return `${email.slice(0, 1)}•••@${email.slice(at + 1)}`;
}
