# Contributing to Prepublic

Thanks for helping. Prepublic is deliberately small: a focused, dependency-free CLI and a self-contained report. Please keep changes in that spirit.

## Setup

You need Node.js 20+ and Git. There are no dependencies to install.

```sh
npm test            # run the full test suite
npm run examples    # generate synthetic example repositories into examples/
npm run scan:self   # scan this repository with Prepublic
npm run screenshots # regenerate docs/screenshots with a local headless Chrome or Edge
node bin/prepublic.js examples/leaky-service
```

## Ground rules

- **Read-only.** Scans must never write to the scanned repository. Run Git only through `src/git.js`, which applies the hardening flags. Add a test if you add a Git command.
- **No raw secrets in output.** New detectors must return values only to in-memory code; anything that reaches a report goes through `maskValue`/`redactLine` and the final `sanitizeReport` pass. The report tests assert that no fake secret appears in any output format; extend them for new rules.
- **No secret-shaped strings in this repository.** Test data comes from `scripts/make-examples.mjs`, which assembles fake tokens at runtime. Never paste a realistic token into a test or doc. `npm run scan:self` must stay clean.
- **No runtime dependencies, no network, no telemetry.** Propose any exception in an issue first.
- **Honest wording.** Findings explain why they matter and what to do. The tool never claims a repository is "safe".

## Adding a detector

1. Add the rule to `src/rules/secrets.js` (or `files.js` / `personal.js`) with a severity, a confidence and placeholder handling.
2. Add positive and negative cases to `test/secrets.test.js` (or `test/config.test.js`).
3. If it is relevant to a realistic leak, add it to an example repository and assert it in `test/scan.test.js`.

## Pull requests

- Keep pull requests focused and describe the user-visible change.
- `npm test` must pass on Linux, macOS and Windows (CI runs all three).
- Update `CHANGELOG.md` under "Unreleased".

By contributing you agree that your contributions are licensed under the MIT License.
