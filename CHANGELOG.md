# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-11-30

### Added
- Read-only, hardened scan of a local Git repository: secrets in tracked files, secrets and sensitive files in history, sensitive and unignored files, personal paths, internal markers and network references, author emails, `.gitignore` gaps, README, license, community files, tests and CI.
- Optional Gitleaks integration with redaction and merged results.
- Self-contained HTML report designed as a clearance record: verdict, check gauge, exposure ledger with one mark per finding, master-detail findings with redacted evidence, checklist and coverage tabs, light and dark themes, keyboard navigation, linkable view state, embedded IBM Plex fonts and a strict hash-based CSP. Markdown and JSON output.
- CLI with `--demo`, `--fail-on` for CI, `.prepublic.json` suppressions and inline `prepublic:allow`.
- Synthetic example repositories and a test suite covering detection, read-only behaviour, hostile repository config, report sanitization and the CLI.
