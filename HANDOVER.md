# HANDOVER: Prepublic

_Last updated: 2026-12-24 (v0.3.0 on GitHub and npm; v0.3.1 prepared on branch `docs/readme-0.3.1`)_

**Status: npm serves `prepublic` 0.3.0, `ai-session-doctor` 0.1.2 and `ai-config-inspector` 0.1.1 (checked 2026-12-24).**

## Open: release 0.3.1 (README only)
npm shows a new README only after a new version is published.
1. Merge `docs/readme-0.3.1` into `main` once CI is green.
2. On `main`: `npm login`, then `npm publish` (approve in the browser; the link expires after about 5 minutes). On Windows use `npm.cmd`.
3. `gh release create v0.3.1`, check `npm view prepublic version` and the README on npmjs.com, then remove this section.

## v0.3.1 (2026-12-24)
- README cut to the essentials: command first, difference from secret scanners, example labelled as a demo repository (the red "NOT READY TO PUBLISH" was read as the status of the package itself). Details moved to `docs/usage.md`, `docs/report.md`, `docs/checks.md` and `docs/security-and-limits.md`.
- `scripts/screenshots.mjs`: shortened terminal picture in Geist Mono, new `report-overview.png`. The whole script was run on Linux; all pictures show 0.3.1.
- Scanner unchanged. 48 tests pass, self-scan has no blockers.

## v0.3.0 (2026-12-23)
- `src/next-steps.js` turns findings into ordered steps (`replace`, `remove`, `history`, `fixtures`, `review`). Used by the terminal summary (`src/cli.js`), the Markdown report and `nextSteps` in the JSON report. The HTML report does not show the steps yet.
- `test/next-steps.test.js` runs the printed commands on the demo repository and scans the resulting copy: no secrets left, branch and commit of the original unchanged. The same walk-through was done by hand in Windows PowerShell.
- `license-missing` is medium instead of high. Garbled characters in the limitations text fixed (`src/scan.js`).
- README: terminal output on top (`docs/screenshots/terminal.png`, made by `npm run screenshots`), limits before features.
- First-user check of 0.2.0 on twelve local repositories: most false alarms are fake credentials in test files, hence the separate step.

## State
- Scanner, CLI, optional Gitleaks run, HTML/Markdown/JSON reports, synthetic examples, tests and docs are complete.
- Renamed from RepoReady to **Prepublic** (npm `prepublic` was free on 2026-11-30; `repoready` is taken). The on-disk folder is still `repoready`, which does not affect anything that ships.
- Released 2026-11-30:
  - GitHub: https://github.com/egemenozen1/prepublic (public; private vulnerability reporting on; topics set).
  - npm: https://www.npmjs.com/package/prepublic (`0.2.0` is `latest`, 31 files, shasum `a20a4cd0…`; `0.1.0` still published). npm account `egemnozn` with 2FA.
  - Releases: https://github.com/egemenozen1/prepublic/releases/tag/v0.2.0 (tag on `6cee823`) and v0.1.0 (tag on `01ace92`).
- Commit identity is the GitHub noreply address, set in the repository-local Git config. The pre-rewrite commits remain only in the local reflog (never pushed; keep unless the owner decides otherwise).
- Windows note: PowerShell blocks `npm.ps1` here, so use `npm.cmd` in the terminal.

## v0.2.0 release (2026-11-30)
- Report redesign only; scanner, CLI, Gitleaks and sanitization unchanged.
- Merged through PR #1 by fast-forward, so `main` carries the exact commit CI tested and the noreply identity. Branch `feat/v0.2-visual` is still on the remote (merged).
- CI: 9/9 jobs green on `6cee823`. Two macOS jobs were cancelled at first because GitHub had no runner capacity; they passed on re-run.
- Before publishing: package (31 files, about 131 kB) and full history privacy grep clean; every commit uses the noreply address as author and committer.
- From npm with a clean cache: `npx prepublic@0.2.0 --demo` works; a local install has no dependencies and its `release-ready` demo scans clear.
- npm web 2FA: press Enter in the terminal and approve in the browser. An approval link that sits too long fails with a 404 on `/-/v1/done`; run the publish again.
- Self-scan scores 100. Its only finding is "No code of conduct" (info). A 98 seen before the commit came from `readme-broken-links`, because the README already linked a file that was not tracked yet.
- Not verified: Safari and Firefox rendering (Chromium-based Edge only).

## Report design (src/report/ui), v0.2.0
- Direction: a layered security console. Night (dark, default unless the system prefers light) and Frost (light) themes; glass surfaces over a field of light tinted by the verdict (red, amber, green); bento overview.
- Signature view: the exposure scope. Six category sectors, severity rings (closer to the core is more severe), halo for values also in Git history. Points open findings, sectors and severities filter, a readout previews the hovered point.
- Overview cards: readiness ring (one segment per automated check), where the exposure lives (tracked files, files and history, history only, project setup), scan coverage.
- Assets, all embedded: Geist and Geist Mono (OFL, fonts/OFL.txt), Lucide icons (ISC, ui/icons.js and ui/LICENSE-lucide.txt). icons.js is prepended to app.js by html.js.
- Motion is native (Web Animations, CSS `linear()` spring, view transitions): one load sequence (scope sweep, headline weight, count-ups); everything off under reduced motion. Screenshot scripts force reduced motion so captures show final states.
- Libraries evaluated for motion (Motion, GSAP, React Bits) were not bundled; native APIs covered what the report needs at no weight.

## Report design v0.1.0 (superseded)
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
- `npm test`: 48 tests.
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
