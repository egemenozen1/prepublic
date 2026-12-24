# Usage

[Back to the README](../README.md)

## Options

Install it permanently with `npm install -g prepublic`, or run from source: `git clone https://github.com/egemenozen1/prepublic.git`, then `node bin/prepublic.js path/to/your-repo`.

```text
prepublic [path] [options]

  -o, --out <file>          Write the report to <file>; format follows the extension (.html, .md, .json)
  -f, --format <fmt>        html (default), md or json
      --stdout              Print the md/json report to stdout
      --no-open             Do not open the HTML report in your browser
      --no-history          Skip Git history checks
      --no-snippets         Leave redacted evidence lines out of the report
      --gitleaks <mode>     auto (default: use if installed), off, or require
      --gitleaks-path <bin> Path to a gitleaks executable
      --max-file-mb <n>     Skip content checks for files larger than n MB (default 2)
      --max-history-mb <n>  Stop the history content scan after n MB of patches (default 512)
      --fail-on <severity>  Exit 1 if a finding is at or above: critical, high, medium, low, info
      --demo [name]         Scan a generated synthetic repository: leaky-service (default), almost-ready, release-ready
```

Exit codes: `0` scan completed, `1` `--fail-on` threshold reached, `2` usage or repository error.

## In CI

```yaml
- uses: actions/checkout@v4
  with: { fetch-depth: 0 }           # full history, so history checks are meaningful
- run: npx --yes prepublic@0.3.1 . --no-open --format md --out prepublic.md --fail-on high
```

## Gitleaks integration

With `--gitleaks auto` (default) Prepublic runs `gitleaks git --redact` when the binary is on your `PATH`. Prepublic never downloads Gitleaks. Its report is written to a private temp directory that is deleted immediately, and Prepublic keeps only rule, file, line and commit. Matches that overlap a built-in finding are shown as *confirmed by Gitleaks*. Use `--gitleaks require` to fail when it cannot run.

## Configuration and false positives

Add a `prepublic:allow` comment to a line to skip all line-level checks for it (`gitleaks:allow` also silences Prepublic's secret rules). For broader exclusions, add `.prepublic.json` to the repository root:

```json
{
  "ignorePaths": ["test/fixtures/**", "docs/examples/*.env"],
  "ignoreRules": ["internal-network", "junk/*"]
}
```

Suppressed paths and findings are counted in the report, so exclusions stay visible.
