# Confidential Dividends

Confidential dividend distribution on tokenised shares with correct Swiss withholding tax (VStG).

> **Status:** research prototype. Not audited. Synthetic data and test networks only. Nothing in this repository is legal, tax or investment advice.

## Why this exists

When a Swiss company pays a dividend on tokenised shares in a stablecoin, every holder's gross and net amount becomes public on-chain. The withholding tax does not require that. It is levied on the company, which deducts 35 % and files an aggregate return with the ESTV. This project computes each holder's entitlement on encrypted balances, keeps every amount confidential, and gives each holder a signed statement for the refund.

The design follows the working paper *Confidential Distributions on Tokenised Shares* by Robin Gregory Lefebvre (November 2026), included in [docs/paper/](docs/paper/) as PDF and Word files.

## Goal

A working proof of concept on Ethereum Sepolia, then a limited mainnet proof of concept once the audit and legal gates are passed. See [docs/PILOT.md](docs/PILOT.md).

## What is in this repository

- `src/withholding.js`: the exact arithmetic (BigInt, smallest currency unit) that the encrypted contract must reproduce, with company-level reconciliation of rounding.
- `src/statement.js`: signed holder dividend statement, the private equivalent of a bank's dividend voucher (Art. 14 para. 2 VStG).
- `test/`: tests, including the worked example of the paper (1,250 shares at CHF 2.40).
- `contracts/`: the two CMTAT-Confidential variants side by side (`v0.3.0` audited, default; `v1.0.0` for comparison on Sepolia).

## What is deliberately not here (yet)

- The encrypted distribution contract itself. It must be written against the audited CMTAT-Confidential and then audited.
- Treaty refund procedures for holders abroad.
- Payment in a stablecoin rather than CHF, which needs an advance ruling (see open questions).

## Layout

```
src/withholding.js    reference computation (own code, Apache-2.0)
src/statement.js      signed holder statements
test/                 tests with synthetic data
docs/                 architecture, legal basis, sources, open questions
```

## Quick start

Requires Node.js 22 or later. No dependency to install.

```bash
git clone https://github.com/RobinLefebvreZH/08-confidential-dividends.git
cd 08-confidential-dividends
npm test
```

## Configuration

Copy `.env.example` to `.env` if you need local settings. `.env` is ignored by git and must never contain a private key or any other secret value. See [SECURITY.md](SECURITY.md).

## Legal basis

Every provision below is reproduced **in full, in French and German**, with links to the official source, in [docs/LEGAL_BASIS.md](docs/LEGAL_BASIS.md).

| Provision | Why it matters here |
|---|---|
| Art. 4 para. 1 lit. b VStG | Dividends on shares issued by a Swiss company are subject to withholding tax. A ledger-based share is a share. |
| Art. 13 para. 1 lit. a VStG | Rate of 35 %. |
| Art. 14 VStG | Deduction from the payment whoever the creditor is, and the duty to give the recipient what is needed for the refund. |
| Art. 958f CO | Ten-year retention of the company's records, including the decrypted distribution data. |
| Art. 47 BankG | Where a bank acts as paying agent, per-holder data is covered by professional secrecy. |
| Art. 6 and 8 FADP | Per-holder dividend data is personal data; publishing it is hard to justify. |

## Documentation

- [Paper](docs/paper/): the working paper behind this project
- [Pilot plan](docs/PILOT.md): Sepolia, then mainnet, with gates
- [Architecture](docs/ARCHITECTURE.md): components, flows, trade-offs
- [Legal basis](docs/LEGAL_BASIS.md): full legal texts (FR/DE) with sources
- [Sources](docs/SOURCES.md): every reused component and reference, with links, versions and licences
- [Open questions](docs/OPEN_QUESTIONS.md): legal uncertainties and technical bottlenecks

## Licence and attribution

Code and documentation are licensed under the [Apache License 2.0](LICENSE). The working paper in `docs/paper/` is licensed under [CC BY-ND 4.0](docs/paper/LICENSE.md): it may be shared with attribution, but not altered. Keep the [NOTICE](NOTICE) file and credit the author in any copy or derivative work. [TERMS.md](TERMS.md) sets out the attribution rules, Swiss law and the jurisdiction of the courts of Zurich. Contact: robin.lefebvre.zh@gmail.com. Third-party components keep their own licences ([docs/SOURCES.md](docs/SOURCES.md)).

## Author

Robin Gregory Lefebvre, Zurich. [github.com/RobinLefebvreZH](https://github.com/RobinLefebvreZH)
