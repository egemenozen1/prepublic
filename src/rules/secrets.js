// Built-in secret detectors.
//
// These are deliberately conservative, high-signal formats. Prepublic is not a
// replacement for a dedicated secret scanner: when Gitleaks is installed it is
// used as a second, deeper engine. Raw values found here never leave memory;
// callers only receive a masked preview and the value's length.

const PLACEHOLDER_HINTS = [
  'example', 'sample', 'placeholder', 'your_', 'your-', 'yourkey', 'xxxx', 'changeme', 'change_me',
  'dummy', 'redacted', 'insert', 'replace', '<', '>', '${', '{{', '%(', '***', '…', '...', 'fake', 'notreal', 'not_real',
];

const WEAK_PASSWORD_WORDS = new Set([
  'password', 'pass', 'passwd', 'secret', 'changeme', 'admin', 'root', 'postgres', 'mysql', 'user', 'username',
  'test', 'guest', 'example', 'pwd', 'redis', 'rabbit', 'mongo', 'xxx', 'token',
]);

/** Shannon entropy in bits per character. */
export function entropy(value) {
  if (!value) return 0;
  const counts = new Map();
  for (const ch of value) counts.set(ch, (counts.get(ch) || 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const p = n / value.length;
    h -= p * Math.log2(p);
  }
  return h;
}

export function looksLikePlaceholder(value) {
  const v = value.toLowerCase();
  if (PLACEHOLDER_HINTS.some((hint) => v.includes(hint))) return true;
  if (/^(.)\1+$/.test(v)) return true; // aaaaaaa, 0000000
  if (/^[x*•.\-_0]+$/i.test(v)) return true;
  if (/^(abc|123|abcd|1234|qwerty)/.test(v) && entropy(v) < 3.2) return true;
  return false;
}

const LOCAL_HOST = /@(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|db|database|postgres|mysql|redis|mongo|rabbitmq|host\.docker\.internal)(?=[:/]|$)/i;

/**
 * Each rule: id, title, severity, confidence, regex (global), group (capture
 * index holding the secret), keywords (lowercase prefilter), prefix (number of
 * leading characters that are a public format marker and may be shown).
 */
export const SECRET_RULES = [
  {
    id: 'private-key', title: 'Private key block', severity: 'critical', confidence: 'high',
    re: /-----BEGIN ((?:RSA |DSA |EC |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?)-----/g,
    group: 0, keywords: ['private key'], prefix: 0, describeValue: () => 'private key header',
  },
  {
    id: 'aws-access-key-id', title: 'AWS access key ID', severity: 'critical', confidence: 'high',
    re: /\b((?:AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16})\b/g, group: 1, keywords: ['akia', 'asia', 'abia', 'acca'], prefix: 4,
  },
  {
    id: 'aws-secret-access-key', title: 'AWS secret access key', severity: 'critical', confidence: 'medium',
    re: /aws.{0,64}?(?:secret|sk)[a-z_\-]{0,24}["']?\s*[:=]\s*["']?([A-Za-z0-9/+=]{40})(?![A-Za-z0-9/+=])/gi,
    group: 1, keywords: ['aws'], prefix: 0, minEntropy: 3.5,
  },
  {
    id: 'github-token', title: 'GitHub token', severity: 'critical', confidence: 'high',
    re: /\b((?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,255})\b/g, group: 1, keywords: ['ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_'], prefix: 4,
  },
  {
    id: 'github-fine-grained-token', title: 'GitHub fine-grained token', severity: 'critical', confidence: 'high',
    re: /\b(github_pat_[A-Za-z0-9_]{60,255})\b/g, group: 1, keywords: ['github_pat_'], prefix: 11,
  },
  {
    id: 'gitlab-token', title: 'GitLab personal access token', severity: 'critical', confidence: 'high',
    re: /\b(glpat-[A-Za-z0-9_-]{20,})\b/g, group: 1, keywords: ['glpat-'], prefix: 6,
  },
  {
    id: 'slack-token', title: 'Slack token', severity: 'critical', confidence: 'high',
    re: /\b(xox[abprs]-[A-Za-z0-9-]{10,})\b/g, group: 1, keywords: ['xox'], prefix: 5,
  },
  {
    id: 'slack-webhook', title: 'Slack incoming webhook URL', severity: 'high', confidence: 'high',
    re: /(https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]{16,})/g, group: 1, keywords: ['hooks.slack.com'], prefix: 32,
  },
  {
    id: 'discord-webhook', title: 'Discord webhook URL', severity: 'high', confidence: 'high',
    re: /(https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]{20,})/g, group: 1, keywords: ['/api/webhooks/'], prefix: 0,
  },
  {
    id: 'stripe-secret-key', title: 'Stripe live secret key', severity: 'critical', confidence: 'high',
    re: /\b((?:sk|rk)_live_[A-Za-z0-9]{20,})\b/g, group: 1, keywords: ['_live_'], prefix: 8,
  },
  {
    id: 'google-api-key', title: 'Google API key', severity: 'high', confidence: 'high',
    re: /\b(AIza[0-9A-Za-z_-]{35})(?![0-9A-Za-z_-])/g, group: 1, keywords: ['aiza'], prefix: 4,
  },
  {
    id: 'openai-api-key', title: 'OpenAI API key', severity: 'critical', confidence: 'high',
    re: /\b(sk-(?:(?:proj|svcacct|admin)-[A-Za-z0-9_-]{40,}|[A-Za-z0-9]{20}T3BlbkFJ[A-Za-z0-9]{20}))(?![A-Za-z0-9_-])/g,
    group: 1, keywords: ['sk-'], prefix: 3,
  },
  {
    id: 'anthropic-api-key', title: 'Anthropic API key', severity: 'critical', confidence: 'high',
    re: /\b(sk-ant-(?:api|admin)\d{2}-[A-Za-z0-9_-]{80,})(?![A-Za-z0-9_-])/g, group: 1, keywords: ['sk-ant-'], prefix: 7,
  },
  {
    id: 'npm-token', title: 'npm access token', severity: 'critical', confidence: 'high',
    re: /\b(npm_[A-Za-z0-9]{36})\b/g, group: 1, keywords: ['npm_'], prefix: 4,
  },
  {
    id: 'pypi-token', title: 'PyPI upload token', severity: 'critical', confidence: 'high',
    re: /\b(pypi-AgEIcHlwaS5vcmc[A-Za-z0-9_-]{50,})/g, group: 1, keywords: ['pypi-'], prefix: 5,
  },
  {
    id: 'sendgrid-api-key', title: 'SendGrid API key', severity: 'high', confidence: 'high',
    re: /\b(SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/g, group: 1, keywords: ['sg.'], prefix: 3,
  },
  {
    id: 'telegram-bot-token', title: 'Telegram bot token', severity: 'high', confidence: 'medium',
    re: /\b(\d{8,10}:AA[A-Za-z0-9_-]{33})(?![A-Za-z0-9_-])/g, group: 1, keywords: [':aa'], prefix: 0,
  },
  {
    id: 'azure-storage-key', title: 'Azure storage account key', severity: 'critical', confidence: 'high',
    re: /AccountKey=([A-Za-z0-9+/]{86}==)/g, group: 1, keywords: ['accountkey='], prefix: 0,
  },
  {
    id: 'jwt', title: 'JSON Web Token', severity: 'medium', confidence: 'medium',
    re: /\b(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{16,})(?![A-Za-z0-9_-])/g, group: 1, keywords: ['eyj'], prefix: 3,
  },
  {
    id: 'connection-string-password', title: 'Database or broker URL with password', severity: 'high', confidence: 'medium',
    re: /\b((?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqps?|mssql|sqlserver):\/\/[^\s:@/'"`]+:([^\s@/'"`]{3,})@[^\s'"`]+)/gi,
    group: 2, keywords: ['://'], prefix: 0, contextual: true,
  },
  {
    id: 'url-basic-auth', title: 'URL with embedded credentials', severity: 'high', confidence: 'medium',
    re: /\b(https?:\/\/[^\s:@/'"`]+:([^\s@/'"`]{6,})@[^\s'"`]+)/gi, group: 2, keywords: ['://'], prefix: 0, contextual: true,
  },
  {
    id: 'generic-secret', title: 'Hard-coded secret assignment', severity: 'medium', confidence: 'medium',
    re: /\b([A-Za-z0-9_.-]*(?:password|passwd|secret|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key|token)[A-Za-z0-9_.-]*)["']?\s*(?:[:=]|=>|:=)\s*["'`]([^"'`\s]{8,200})["'`]/gi,
    group: 2, keywords: ['pass', 'secret', 'key', 'token'], prefix: 0, minEntropy: 3.0, generic: true,
  },
];

const RULE_BY_ID = new Map(SECRET_RULES.map((r) => [r.id, r]));
export const getSecretRule = (id) => RULE_BY_ID.get(id);

/** Mask a secret value: public format prefix + bullets + length. */
export function maskValue(rule, value) {
  if (rule.describeValue) return rule.describeValue(value);
  const keep = Math.min(rule.prefix || 0, Math.max(0, value.length - 8));
  return `${value.slice(0, keep)}${'•'.repeat(8)} (${value.length} chars)`;
}

/**
 * Find secrets in a single line of text.
 * @returns {{rule: object, value: string, index: number, severity: string}[]}
 */
export function findSecretsInLine(line, { path = '' } = {}) {
  if (line.length > 20000) return [];
  const lower = line.toLowerCase();
  if (lower.includes('prepublic:allow') || lower.includes('gitleaks:allow')) return [];
  const hits = [];
  const taken = [];
  for (const rule of SECRET_RULES) {
    if (!rule.keywords.some((k) => lower.includes(k))) continue;
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(line)) !== null) {
      if (m[0].length === 0) { rule.re.lastIndex++; continue; }
      const value = m[rule.group] ?? m[0];
      const index = m.index + m[0].indexOf(value);
      // Skip overlaps with an earlier, more specific rule.
      if (taken.some(([s, e]) => index < e && index + value.length > s)) continue;
      const verdict = evaluate(rule, value, m, line, path);
      if (!verdict) continue;
      taken.push([index, index + value.length]);
      hits.push({ rule, value, index, severity: verdict.severity, confidence: verdict.confidence });
    }
  }
  return hits;
}

function evaluate(rule, value, match, line, path) {
  let severity = rule.severity;
  let confidence = rule.confidence;
  if (rule.id !== 'private-key' && looksLikePlaceholder(value)) return null;
  if (rule.minEntropy && entropy(value) < rule.minEntropy) return null;
  if (rule.contextual) {
    const word = value.toLowerCase();
    if (WEAK_PASSWORD_WORDS.has(word) || looksLikePlaceholder(word)) return null;
    if (LOCAL_HOST.test(match[1])) {
      severity = 'low';
      confidence = 'low';
    }
  }
  if (rule.generic) {
    const name = match[1].toLowerCase();
    if (/^(true|false|null|none|undefined)$/i.test(value)) return null;
    // Values that are code references, not literals.
    if (/^(process\.env|os\.environ|env\(|getenv|config\.|settings\.)/i.test(value)) return null;
    if (/(_file|_path|_url|_name|_header|_field|_length|_type|_env|_var)$/.test(name)) return null;
    if (/^[a-z]+([A-Z][a-z]+)+$/.test(value)) return null; // camelCase identifiers
    if (/^[\w.-]+\.(json|ya?ml|txt|pem|key|env)$/i.test(value)) return null;
    if (/^https?:\/\/[\w.-]+(:\d+)?(\/[a-z_-]*)*$/i.test(value)) return null; // plain address: no login, query or token-like path
    if (name.includes('token') && !/(access|auth|api|secret|bearer|refresh|bot)/.test(name) && entropy(value) < 3.8) return null;
  }
  if (isLikelyFixturePath(path) && severity !== 'low') {
    confidence = confidence === 'high' ? 'medium' : 'low';
  }
  return { severity, confidence };
}

export function isLikelyFixturePath(path) {
  return /(^|\/)(tests?|__tests__|spec|fixtures?|testdata|examples?|samples?|mocks?|docs?)\//i.test(path)
    || /\.(test|spec)\.[a-z]+$/i.test(path);
}

/**
 * Replace every detected secret on a line with a marker and clip it so that
 * evidence can be shown safely.
 */
export function redactLine(line, hits, maxLength = 160) {
  let out = line;
  // Replace from the right so indexes stay valid.
  const sorted = [...hits].sort((a, b) => b.index - a.index);
  for (const h of sorted) {
    if (h.rule.id === 'private-key') continue; // header line is not secret
    out = out.slice(0, h.index) + `‹redacted:${h.rule.id}›` + out.slice(h.index + h.value.length);
  }
  // Second pass: anything that still looks like a secret is removed too.
  const again = findSecretsInLine(out);
  for (const h of again.sort((a, b) => b.index - a.index)) {
    if (h.rule.id === 'private-key') continue;
    out = out.slice(0, h.index) + `‹redacted:${h.rule.id}›` + out.slice(h.index + h.value.length);
  }
  out = out.trim();
  if (out.length > maxLength) {
    const first = out.indexOf('‹redacted');
    const start = Math.max(0, Math.min(first === -1 ? 0 : first - 40, out.length - maxLength));
    out = (start > 0 ? '…' : '') + out.slice(start, start + maxLength) + (start + maxLength < out.length ? '…' : '');
  }
  return out;
}
