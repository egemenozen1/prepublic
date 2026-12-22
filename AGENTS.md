# Prepublic: agent instructions

Shared instructions for coding agents (Claude, Codex). Current state lives in `HANDOVER.md`.

## Product
Local-first, read-only CLI that checks a Git repository before it is made public and writes a sanitized report (HTML/Markdown/JSON). Zero runtime dependencies; Node.js >= 20 and Git.

## Layout
- `bin/prepublic.js`: entry point. `src/cli.js`: argument parsing, terminal summary, output.
- `src/next-steps.js`: the ordered to-do list printed in the terminal and in the Markdown and JSON reports.
- `src/scan.js`: orchestration, verdict, score, checklist, limitations, final `sanitizeReport` pass.
- `src/git.js`: the only place Git is spawned; applies hardening flags and `GIT_OPTIONAL_LOCKS=0`.
- `src/checks/`: `worktree.js` (tracked files), `history.js` (all local refs), `project.js` (gitignore, docs, license, config).
- `src/rules/`: detectors (`secrets.js`, `files.js`, `personal.js`). `src/gitleaks.js`: optional Gitleaks run.
- `src/report/`: `markdown.js`, `html.js` (+ `ui/` template, CSS, vanilla JS and `icons.js` from Lucide, ISC; `fonts/` Geist and Geist Mono, OFL; CSP by hash). Design: a layered security console, Night/Frost themes, glass surfaces over light tinted by the verdict, an exposure scope (category sectors × severity rings) as the signature view, severity color reserved for meaning.
- `scripts/make-examples.mjs`: synthetic repos (fake tokens assembled at runtime). `scripts/screenshots.mjs`: README images.

## Non-negotiables
- Never write to the scanned repository; never run Git outside `src/git.js`.
- Raw secret values must never reach any output. Extend `test/report.test.js` when adding rules.
- Never commit secret-shaped strings (tests and docs use the generator). `npm run scan:self` must pass.
- No runtime dependencies, network calls or telemetry. Never claim a repository is "safe".

## Verify
`npm test` (node:test). For UI changes: `node bin/prepublic.js <repo> --out .prepublic/x.html` and check desktop + 375px widths; no inline `style=` attributes (CSP).
