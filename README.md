<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="Prepublic" width="236" height="48">
  </picture>
</p>

<p align="center"><strong>Know what you expose before you make a repository public.</strong></p>

```sh
cd your-project
npx prepublic
```

**Gitleaks and TruffleHog look for secrets. Prepublic answers the wider question: can this repository go public?** One local, read-only scan covers secrets, Git history, personal data, sensitive files and licensing, and ends in a numbered list of what to fix first.

**Example:** scanning a demo repository full of fake secrets.

![Shortened terminal output of npx prepublic --demo on a repository full of fake secrets: not ready to publish, twelve problems to fix first, the first credentials with file and line, then the headings of the next steps](docs/screenshots/terminal.png)

<sub>Shortened output. Run <code>npx prepublic --demo</code> to see all of it: it builds the fake repository, scans it and deletes it again.</sub>

No account and no configuration. You need Node.js 20 or newer and Git. A full report also opens in your browser; it is saved in your system temp folder, not in your project (`--no-open` turns that off).

## What it checks

- **Secrets** in files: cloud, Git host, payment, AI and package registry tokens, private keys, database URLs, hard-coded passwords
- **Git history:** secrets and sensitive files that were deleted but are still in old commits, and author emails that will become public
- **Sensitive files:** `.env`, keystores, Terraform state, database dumps, shell history
- **Personal and internal data:** home-directory paths, confidentiality notices, private IPs, internal hostnames
- **Project setup:** `.gitignore` gaps, oversized files, README, license, tests, CI

Every finding says why it matters, where it is and how to fix it. [Full list of checks](docs/checks.md)

## The report

![Overview of the report for the demo repository: the verdict, a map with one point per finding, and a readiness ring](docs/screenshots/report-overview.png)

One offline HTML page, here for the same demo repository. It also exports to Markdown, JSON and PDF. [More about the report](docs/report.md)

## Why you can trust it with a private repository

- **Local:** no telemetry, no accounts, no network requests. Zero runtime dependencies.
- **Read-only:** it never changes the repository, and a hostile `.git/config` cannot execute code during a scan.
- **Nothing leaks through the report:** raw secret values never reach the output. Personal paths, user names and emails are masked.

## What it cannot do

- **A clean result is not proof.** It looks for known patterns, so unusual, encoded or split secrets can be missed.
- **There will be false alarms,** mostly fake credentials in tests. They are listed separately.
- **It only sees what is in Git on your computer,** not issues, pull requests, wikis, CI logs or branches that exist only on the server.

[Security model and all limitations](docs/security-and-limits.md)

## How it compares

| Tool | Focus | Where Prepublic differs |
|---|---|---|
| Gitleaks, TruffleHog, detect-secrets | Deep secret detection | Adds history clean-up steps, personal data, files and licensing. [Runs Gitleaks too](docs/usage.md#gitleaks-integration) if it is installed; for deeper detection, use both |
| GitHub secret scanning | Secrets, on the server | Runs before anything leaves your machine, on any host |
| Repolinter | Required files and metadata | Also checks secrets, history and personal data |
| OpenSSF Scorecard | Security posture of public projects | Runs before the project is public |

## More

- [All options, CI, configuration and false positives](docs/usage.md)
- [Contributing and development](CONTRIBUTING.md)
- [Report a vulnerability](SECURITY.md)
- [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE). The report embeds the Geist and Geist Mono typefaces, licensed under the SIL Open Font License 1.1 ([notice](src/report/fonts/OFL.txt)), and icons from [Lucide](https://lucide.dev), licensed under ISC ([notice](src/report/ui/LICENSE-lucide.txt)).
