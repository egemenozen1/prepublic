# HANDOVER: Prepublic

_Last updated: 2026-11-30 (v0.1.0, ready for release review, not released)_

## State
- Scanner, CLI, optional Gitleaks run, HTML/Markdown/JSON reports, synthetic examples, tests and docs are complete.
- Renamed from RepoReady to **Prepublic** (npm `prepublic` was free on 2026-11-30; `repoready` is taken). The on-disk folder is still `repoready`, which does not affect anything that ships.
- Local Git repository only (`main`, one commit; author and committer are the GitHub noreply address, set in the repository-local config). **No remote, nothing pushed or published.** `package.json` keeps `"private": true` until publishing is approved.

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

## Open (owner)
1. Approve publishing. Then: create the GitHub repository, replace `<owner>` in README.md, remove `"private": true`, push, and run `npm publish`.
2. The pre-rewrite commit is still in the local reflog only (never pushed). Prune it with `git reflog expire --expire=now --all && git gc --prune=now` if wanted.

## Not verified
- Real Gitleaks binary (integration tested against a contract-faithful fake).
- CI on GitHub; Node 20 and 22; Safari and Firefox rendering.
