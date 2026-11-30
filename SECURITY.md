# Security policy

Prepublic handles sensitive material by design, so we take reports seriously.

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private vulnerability reporting ("Report a vulnerability" on the Security tab of this repository). Include steps to reproduce and the affected version. You can expect an acknowledgement within a few days.

## In scope

- A raw secret value, an unmasked personal path or an unmasked email reaching any report format (HTML, Markdown, JSON, terminal).
- A scan writing to the scanned repository, or executing code configured by the scanned repository.
- Script injection or external resource loading in the HTML report.
- Gitleaks report files left on disk after a scan.

## Out of scope

- Secrets that Prepublic fails to *detect*. That is a detection gap; please open a regular issue with a synthetic example (never a real credential).
