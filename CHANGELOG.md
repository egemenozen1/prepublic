# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.1] - 2026-12-24

Documentation only; the scanner is unchanged.

### Changed
- Shorter README: the command comes first, followed by how Prepublic differs from secret scanners. The example is labelled as a demo repository above the picture and in it.
- The terminal picture is shortened so that it can be read on npm.
- Options, CI, Gitleaks and configuration moved to `docs/usage.md`, the report to `docs/report.md`, the full list of checks to `docs/checks.md`, and the security model and limitations to `docs/security-and-limits.md`.
- All screenshots regenerated with the current version.

## [0.3.0] - 2026-12-23

### Added
- The terminal output is now a numbered to-do list instead of a list of findings: which credentials to replace and where, which files to take out of Git, how to publish a copy without the old history, and what to look at. The same steps are in the Markdown report and, as `nextSteps`, in the JSON report.
- Secrets in test and example files are listed separately, with the `.prepublic.json` line that silences them if they are fake. They still count as blockers.
- The summary says how many files are not in Git yet, because only their names are checked.
- `FORCE_COLOR` is respected.

### Changed
- A missing license is now medium ("review") instead of high ("not ready"): it is a decision, not a leak. A CI job with `--fail-on high` no longer fails because of it; use `--fail-on medium` to keep that.
- The `.gitignore` finding names the missing patterns in its fix.
- Running outside a Git repository explains what to do.

### Fixed
- A plain web address assigned to a name such as `api-key` or `token` is no longer reported as a secret.
- Garbled characters in the limitations text of every report created without Gitleaks.
- Control characters in file names of a scanned repository can no longer reach the terminal.

## [0.2.0] - 2026-11-30

### Changed
- Redesigned HTML report: a layered security console with Night (dark) and Frost (light) themes, glass surfaces over light tinted by the verdict, and a bento overview.
- New exposure scope replaces the exposure ledger: one point per finding in six category sectors, placed by severity, with a halo for values that are also in Git history. Points open findings; sectors and severities filter.
- New overview cards: a readiness ring with one segment per automated check, where the exposure lives (tracked files, history, both, project setup), and scan coverage.
- Findings: severity pills, terminal-style evidence and command blocks, numbered fix steps, a sliding tab indicator and a preview readout in the scope.
- Typography is now Geist and Geist Mono (OFL), with Lucide icons (ISC), all embedded; the report still makes no network requests.
- New logo: an aperture P.
- Motion is native (Web Animations, CSS and view transitions) and off when the reader prefers reduced motion.

## [0.1.0] - 2026-11-30

### Added
- Read-only, hardened scan of a local Git repository: secrets in tracked files, secrets and sensitive files in history, sensitive and unignored files, personal paths, internal markers and network references, author emails, `.gitignore` gaps, README, license, community files, tests and CI.
- Optional Gitleaks integration with redaction and merged results.
- Self-contained HTML report designed as a clearance record: verdict, check gauge, exposure ledger with one mark per finding, master-detail findings with redacted evidence, checklist and coverage tabs, light and dark themes, keyboard navigation, linkable view state, embedded IBM Plex fonts and a strict hash-based CSP. Markdown and JSON output.
- CLI with `--demo`, `--fail-on` for CI, `.prepublic.json` suppressions and inline `prepublic:allow`.
- Synthetic example repositories and a test suite covering detection, read-only behaviour, hostile repository config, report sanitization and the CLI.
