# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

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
