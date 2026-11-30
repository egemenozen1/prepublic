// Path-based classification of files that should rarely be published.

const base = (p) => p.slice(p.lastIndexOf('/') + 1);

/** Files that usually contain credentials or private data. */
export const SENSITIVE_FILE_RULES = [
  { id: 'env-file', title: 'Environment file', severity: 'high',
    test: (p) => /^\.env(\.[\w-]+)?$/i.test(base(p)) && !/\.(example|sample|template|dist|defaults?)$/i.test(base(p)) && !/^\.env\.(test|ci)$/i.test(base(p)),
    why: 'Environment files usually hold API keys, database passwords and service tokens.' },
  { id: 'private-key-file', title: 'Private key or certificate store', severity: 'critical',
    test: (p) => /^(id_(rsa|dsa|ecdsa|ed25519)|.*\.(pem|key|p12|pfx|jks|keystore|ppk|p8))$/i.test(base(p)) && !/\.pub$/i.test(p),
    why: 'Private keys grant access to servers, signing identities or encrypted data.' },
  { id: 'cloud-credentials', title: 'Cloud or tool credential file', severity: 'critical',
    test: (p) => /(^|\/)\.aws\/credentials$/i.test(p) || /(^|\/)\.docker\/config\.json$/i.test(p) || /(^|\/)\.kube\/config$/i.test(p)
      || /^(credentials|client_secrets?|service[-_]?account.*|gcp[-_].*key.*|firebase[-_]adminsdk.*)\.json$/i.test(base(p))
      || /^(\.git-credentials|\.netrc|_netrc|\.pgpass|\.htpasswd|\.pypirc|kubeconfig)$/i.test(base(p)),
    why: 'These files store reusable credentials for cloud accounts, registries or services.' },
  { id: 'package-auth-config', title: 'Package manager config (may contain auth token)', severity: 'medium',
    test: (p) => /^(\.npmrc|\.yarnrc\.yml|pip\.conf|\.gem\/credentials|settings-security\.xml|nuget\.config)$/i.test(base(p)),
    why: 'Registry configuration files often carry authentication tokens.', contentCheck: /(_authToken|_auth|npmAuthToken|password|:_password|apikey)\s*[=:]/i },
  { id: 'infra-state', title: 'Infrastructure state or variables', severity: 'high',
    test: (p) => /\.(tfstate|tfstate\.backup)$/i.test(p) || /\.tfvars(\.json)?$/i.test(p) && !/example/i.test(p),
    why: 'Terraform state and variable files frequently contain plaintext secrets and internal topology.' },
  { id: 'password-database', title: 'Password manager or keychain database', severity: 'critical',
    test: (p) => /\.(kdbx?|keychain|keychain-db|1pif|agilekeychain)$/i.test(p),
    why: 'Credential vaults must never be published, even when encrypted.' },
  { id: 'vpn-or-ssh-config', title: 'VPN profile or SSH configuration', severity: 'high',
    test: (p) => /\.(ovpn|rdp)$/i.test(p) || /(^|\/)\.ssh\//.test(p),
    why: 'Connection profiles expose hostnames, users and sometimes embedded keys.' },
  { id: 'http-archive', title: 'HTTP archive (HAR) capture', severity: 'high',
    test: (p) => /\.har$/i.test(p),
    why: 'HAR captures include cookies, authorization headers and session tokens.' },
  { id: 'database-dump', title: 'Database file or dump', severity: 'medium',
    test: (p) => /\.(sqlite3?|db|mdb|accdb|dump|bak\.sql)$/i.test(p) || (/\.sql$/i.test(p) && /(dump|backup|prod|export)/i.test(p)),
    why: 'Databases and dumps can contain personal data, customer records or password hashes.' },
  { id: 'app-secrets-config', title: 'Application secrets file', severity: 'high',
    test: (p) => /^(secrets?\.(ya?ml|json|toml|ini)|wp-config\.php|local\.settings\.json|appsettings\.(production|prod)\.json|master\.key|credentials\.yml\.enc)$/i.test(base(p)),
    why: 'Framework secrets files hold signing keys and production credentials.' },
  { id: 'shell-history', title: 'Shell or tool history file', severity: 'high',
    test: (p) => /^\.(bash|zsh|sh|psql|mysql|python|node_repl)_history$/i.test(base(p)) || /^\.lesshst$/i.test(base(p)),
    why: 'History files often contain typed passwords, tokens and internal hostnames.' },
];

/** Clutter that is harmless but looks unprofessional or leaks environment details. */
export const JUNK_FILE_RULES = [
  { id: 'os-metadata', title: 'Operating system metadata files', severity: 'low',
    test: (p) => /^(\.DS_Store|Thumbs\.db|desktop\.ini|ehthumbs\.db|\._.+)$/i.test(base(p)),
    why: 'OS metadata files can reveal local folder names and are noise for users.' },
  { id: 'dependency-dir', title: 'Committed dependency or virtualenv directory', severity: 'medium',
    test: (p) => /(^|\/)(node_modules|bower_components|\.venv|venv|env\/lib|vendor\/bundle|\.pnpm-store)\//.test(p),
    why: 'Vendored dependencies bloat the repository and may embed third-party licences or binaries.' },
  { id: 'build-artifacts', title: 'Build or cache artefacts', severity: 'low',
    test: (p) => /(^|\/)(__pycache__|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.next|\.nuxt|\.turbo|\.parcel-cache|\.gradle|coverage|\.nyc_output|target\/debug|target\/release)\//.test(p) || /\.(pyc|pyo|class|o|obj)$/i.test(p),
    why: 'Generated files belong in .gitignore; they often contain absolute local paths.' },
  { id: 'log-files', title: 'Log files', severity: 'medium',
    test: (p) => /\.log$/i.test(p) || /(^|\/)(npm-debug|yarn-error|pnpm-debug)\.log/i.test(p),
    why: 'Logs routinely capture tokens, user data, stack traces and local paths.' },
  { id: 'editor-backup', title: 'Editor backup or swap files', severity: 'low',
    test: (p) => /\.(swp|swo|bak|orig|rej|tmp)$/i.test(p) || /~$/.test(p),
    why: 'Backup and swap files can contain older revisions with removed content.' },
  { id: 'ide-workspace', title: 'Personal IDE workspace files', severity: 'low',
    test: (p) => /(^|\/)\.idea\/(workspace|usage\.statistics|tasks|shelf)/.test(p) || /\.(suo|user|code-workspace)$/i.test(p) || /(^|\/)\.vs\//.test(p),
    why: 'Workspace files store personal paths, recent files and machine-specific settings.' },
];

export const LARGE_FILE_WARN = 10 * 1024 * 1024; // 10 MB
export const LARGE_FILE_HIGH = 50 * 1024 * 1024; // GitHub warns at 50 MB
export const LARGE_FILE_BLOCK = 100 * 1024 * 1024; // GitHub rejects files over 100 MB

export function classifySensitive(path) {
  return SENSITIVE_FILE_RULES.find((r) => r.test(path)) || null;
}

export function classifyJunk(path) {
  return JUNK_FILE_RULES.find((r) => r.test(path)) || null;
}

export const KNOWN_TEXT_EXTENSIONS = /\.(md|txt|json|ya?ml|toml|ini|cfg|conf|env|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|cs|php|sh|ps1|bat|html?|css|scss|xml|sql|properties|gradle|tf|dockerfile)$/i;
