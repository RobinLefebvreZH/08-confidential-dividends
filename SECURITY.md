# Security policy

## Reporting a vulnerability

Please do **not** open a public issue for a security problem.

Report it privately through one of these channels:

1. **GitHub private reporting** (preferred): **Security** tab of this repository, then **Report a vulnerability**. The report stays private until a fix is published.
2. **E-mail**: robin.lefebvre.zh@gmail.com, subject `[SECURITY] <repository name>`. E-mail is not encrypted, so describe the problem without attaching exploit code, keys or personal data; a secure channel will be agreed for the details.

You will receive an acknowledgement within five working days.

Include, if you can, the affected file or contract, the steps to reproduce, and the impact you expect. Never include real personal data, private keys or production credentials in a report.

## Scope

This repository is a research prototype. It has **not** been audited and must not hold real assets or real personal data. Components taken from third parties (listed in [docs/SOURCES.md](docs/SOURCES.md)) should be reported to their own maintainers as well.

## Handling of secrets

- No secret, key or credential is ever committed. Configuration lives in a local `.env` file, which is ignored by git; `.env.example` lists the variable names only.
- Every push and pull request is scanned by [Gitleaks](https://github.com/gitleaks/gitleaks) in CI.
- GitHub secret scanning and push protection are enabled on the repository.
