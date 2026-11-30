# HANDOVER: Prepublic

_Last updated: 2026-11-30 (v0.1.0 released)_

## State
- Scanner, CLI, optional Gitleaks run, HTML/Markdown/JSON reports, synthetic examples, tests and docs are complete.
- Renamed from RepoReady to **Prepublic** (npm `prepublic` was free on 2026-11-30; `repoready` is taken). The on-disk folder is still `repoready`, which does not affect anything that ships.
- Released 2026-11-30:
  - GitHub: https://github.com/egemenozen1/prepublic (public; private vulnerability reporting on; topics set).
  - npm: https://www.npmjs.com/package/prepublic (`0.1.0`, `latest`, 30 files, shasum `b43d5aa6…`). npm account `egemnozn` with 2FA.
  - Release: https://github.com/egemenozen1/prepublic/releases/tag/v0.1.0 (tag on `01ace92`).
- Commit identity is the GitHub noreply address, set in the repository-local Git config. The pre-rewrite commits remain only in the local reflog (never pushed; keep unless the owner decides otherwise).
- Windows note: PowerShell blocks `npm.ps1` here, so use `npm.cmd` in the terminal.

## Report design (src/report/ui)
- Direction: a clearance record. The page is a paper sheet (light) or carbon sheet (dark). Color appears only where it carries meaning (severity, check status). The motif is redaction marks: logo, evidence bars, ledger marks.
- Composition:
  - Field row: repository, revision, inspected scope, engines, issue date.
  - Stamp verdict and check gauge.
  - Exposure ledger: one mark per finding across six categories; select a mark to open it, a category to filter.
  - Tabs: Findings, Checklist, Coverage.
  - Findings are master-detail at 1101 px and wider, with inline detail below that.
- Type: IBM Plex Sans (variable) and Plex Mono 400/500, embedded as woff2 data URIs (`src/report/fonts`, SIL OFL 1.1, licence in `OFL.txt`).
- Constraints kept:
  - Vanilla JS and CSS, no dependencies.
  - No inline `style=` attributes.
  - CSP by hash (`font-src data:` for the fonts).
  - No network.
- Three directions were mocked before choosing: Dossier (chosen), Instrument (its unit marks were adopted) and Signal (rejected).

## Run
- `node bin/prepublic.js <repo>` or `node bin/prepublic.js --demo [leaky-service|almost-ready|release-ready]`.
- `npm test`: 40 tests, about 20 s.
- `npm run scan:self` must exit 0.
- `npm run screenshots` regenerates `docs/screenshots/*` with local Edge or Chrome.

## Verified (2026-11-30, Windows 11, Node 24.22, Git 2.55)
- 40/40 tests pass: scanner regression, read-only and hostile-config hardening, sanitization, CSP and embedded fonts, CLI, `--demo`.
- Rendered UI at 1440 px (both themes) and 375 px:
  - No horizontal overflow; fonts load offline.
  - Interactions work: ledger marks and categories, severity filters, chips, search and Escape, `j`/`k` and arrow keys, tabs and tab arrows, checklist links, reviewed state, hide-reviewed, theme toggle, export menu (focus and Escape), JSON export, the `/` shortcut.
  - No console or CSP errors.
- WCAG AA text contrast in both themes (minimum 4.63 light, 5.26 dark); field borders at least 3:1.
- `npm pack`: 30 files, about 144 KB.
- Privacy grep is clean in the tarball, the tracked files and the full reachable Git history: no personal email, private paths or internal references.

## Release checks (2026-11-30)
- GitHub CI green on ubuntu, macos and windows × Node 20, 22, 24 (run 46507468293).
- Real Gitleaks 8.30.1 (official release, checksum verified, isolated scratchpad):
  - Merged and redacted on the synthetic repositories: 8 findings confirmed, no raw values.
  - `--gitleaks require` without the binary exits 2.
  - Gitleaks finds no leaks in this repository's history.
- Published package verified from a clean npm cache:
  - `npx prepublic@0.1.0 --demo` and `--version` work.
  - Local install has 0 dependencies; the `release-ready` demo scans clear.

## Next release
- Bump `version` in package.json and `src/version.js`, then add a CHANGELOG entry.
- Wait for green CI, then `npm.cmd publish` (2FA), `gh release create vX.Y.Z`.

## Not verified
- Safari and Firefox rendering of the HTML report (Chromium-based Edge only).
- Gitleaks on macOS and Linux (tested on Windows only).
