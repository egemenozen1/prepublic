# What Prepublic checks

[Back to the README](../README.md)

| Area | Examples |
|---|---|
| **Secrets in files** | AWS, GitHub, GitLab, Slack, Stripe, Google, OpenAI, Anthropic, npm, PyPI, SendGrid, Azure, Telegram tokens; private key blocks; JWTs; database and URL credentials; hard-coded `password = "…"` assignments (entropy-checked, placeholders ignored) |
| **Git history** | Secrets that were removed but remain in old commits on any local ref; sensitive files that were deleted but are still retrievable; large blobs; non-noreply author emails that will become public |
| **Sensitive files** | `.env`, private keys and keystores, cloud credential files, Terraform state, HAR captures, database dumps, shell history, registry configs with auth tokens; sensitive files that are untracked *and* not ignored |
| **Personal & internal data** | Absolute home-directory paths (your OS user name), confidentiality notices, private IPs and internal hostnames |
| **Repository hygiene** | `.gitignore` gaps for your stack (verified with `git check-ignore`, including patterns that only your *global* config ignores), committed `node_modules`, logs, OS and IDE clutter, oversized files, symlinks pointing outside the repo, tokens in submodule or remote URLs |
| **Docs & licensing** | README presence, substance and broken relative links; license presence, recognition, unfilled `[year]`/`[fullname]` placeholders, and mismatches with `package.json`, `pyproject.toml` or `Cargo.toml`; CONTRIBUTING, SECURITY, tests, CI |

Every finding explains **why it matters**, **what to do** (including copy-ready commands such as `git rm --cached` or `git filter-repo`), its locations, and redacted evidence.
