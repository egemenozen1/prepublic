# The report

[Back to the README](../README.md)

All pictures show the synthetic repositories from `npx prepublic --demo`, not a real project.

![The full report: verdict, exposure scope with one point per finding, readiness ring, and a finding with redacted evidence](screenshots/report-light.png)

A Prepublic report is one offline page: a verdict, a map of every finding, and the evidence behind each one. Its light follows the verdict: red when something blocks publication, amber when findings need a decision, green when nothing does.

| Dark theme: review required | On a phone |
|---|---|
| ![A repository that needs review, in the dark theme](screenshots/report-dark.png) | ![The report on a phone](screenshots/report-mobile.png) |

- **A verdict you can act on:** *Not ready to publish* (any critical or high finding), *Review before publishing* (medium) or *No blockers detected*. Never "safe".
- **Exposure scope:** every finding is a point in one of six category sectors; the closer to the core, the more severe, and a halo marks values that are also in Git history. Select a point to open it, a sector or a severity to filter.
- **At a glance:** a readiness ring with one segment per automated check, where the exposure lives (tracked files, history, both, or project setup) and what was scanned.
- **Findings with everything needed to fix them:** evidence with secrets replaced by solid redaction marks, numbered fix steps, copy-ready commands, exact paths, lines and commits. List and detail side by side on desktop, inline on phones.
- **Publication checklist:** the automated checks plus the steps no scanner can take for you: rotating exposed credentials, reviewing issues, wikis and CI logs, confirming you have the right to publish.
- **Coverage and limitations:** what was scanned, what was skipped, and why.
- **Made for working through findings:** keyboard navigation (`/` to search, arrows or `j`/`k`), a reviewed state kept only in your browser, light and dark themes, links that keep the current view.
- **Exports:** sanitized Markdown, JSON, or print to PDF. The HTML is one self-contained file: fonts embedded, a strict hash-based Content Security Policy, no external resources.

| Nothing to fix | Publication checklist |
|---|---|
| ![A repository with no blockers: every category clear](screenshots/report-clear.png) | ![The checklist: automated checks and manual steps](screenshots/report-checklist.png) |
