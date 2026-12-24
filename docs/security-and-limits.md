# Security model and limitations

[Back to the README](../README.md)

## Security and privacy model

- **Read-only.** Prepublic only runs read-only Git commands with `GIT_OPTIONAL_LOCKS=0`, so it does not even refresh the index. The test suite verifies that every file in the repository, including `.git`, is byte-for-byte unchanged after a scan.
- **Hardened against hostile repositories.** Git is invoked with `core.fsmonitor=false`, `--no-textconv`, `--no-ext-diff`, a fixed pager and `protocol.allow=never`. The tests include a repository whose config tries to execute commands through fsmonitor, textconv and the pager. Without hardening, plain `git ls-files` and `git log -p` run those commands.
- **No raw secrets in output.** Detectors keep values in memory only. Reports show a public format prefix and the length (`ghp_•••••••• (40 chars)`), evidence lines are redacted, and a final pass re-redacts every string in the report. The absolute repository path is replaced with `<repo>`.
- **No network.** Prepublic makes no network requests. The HTML report loads nothing external.

See [SECURITY.md](../SECURITY.md) to report a vulnerability.

## Limitations

Prepublic reduces risk; it cannot prove that a repository is safe to publish.

- Detection is pattern-based. Unknown token formats and encoded, split or low-entropy secrets can be missed, and some findings will be false positives. Installing Gitleaks broadens coverage.
- Only tracked files (their working-tree versions) and history on **local** refs are inspected. Fetch all branches first. Remote-only branches, pull requests, issues, wikis, releases, CI logs, packages and container images are out of scope.
- Changes introduced only in merge commits are not content-scanned. Binary files and files over the size limit are only checked by name and size.
- If a credential was ever committed, assume it is compromised and rotate it. Rewriting history does not reach existing clones, forks or caches.
- Files that are not in Git yet are checked by name only.
- Prepublic does not test or revoke credentials. It tells you where to replace them; you do it.
- The copy commands it prints were tested in PowerShell and in a POSIX shell. They do not work in the old Windows `cmd.exe`.
