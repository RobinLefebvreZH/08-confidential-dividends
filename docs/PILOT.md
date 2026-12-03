# Pilot plan: Sepolia, then mainnet

The goal is a working proof of concept that shows the direction has real potential, while staying within the law at every step. Each phase ends at a gate. No gate is skipped.

## Phase 0: setup (this commit)

- Repository, licence, terms, security policy, CI with secret scanning.
- Minimal tested code skeleton and full legal basis.

## Phase 1: Sepolia pilot (testnet, synthetic data only)

- Done: `ConfidentialDividend`, kept small because it is new code to audit, with contract tests in Zama's FHE simulator equal to `src/withholding.js` to the centime.
- Done: deployment script for a synthetic test CHF (the audited CMTAT-Confidential v0.3.0) and the dividend contract, on the share register of the 07 pilot.
- Done: local interface for the company and the holders, and signed holder statements.
- Done: "start a new distribution" in the interface, so that several test distributions run on one deployment.
- To do: run three test distributions on Sepolia and compare each holder's figures with `src/withholding.js`.

**Gate 1:** all tests green in CI, no personal data anywhere, a short pilot report added to `docs/`.

## Phase 2: hardening

- External security audit of the own code by a recognised firm. Third-party libraries are used only in audited versions.
- Written legal opinion from a Swiss law firm on the questions in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).
- Data protection impact assessment (Art. 22 FADP) where personal data will be processed.
- Where relevant, an informal exchange with the competent authority (see "Authorities" in OPEN_QUESTIONS.md).

**Gate 2:** audit findings closed, legal opinion positive or its conditions implemented.

## Budget for Phase 2 (estimated with Claude.ai)

Orders of magnitude in CHF, excluding VAT. They are not quotes: they assume a small, well-documented code base and Swiss or European providers, and they must be replaced by at least two written offers before Phase 2 starts.

| Item | Range in CHF (estimated with Claude.ai) |
|---|---|
| Security audit: new FHE distribution contract | 25,000 to 60,000 |
| Tax advice and advance ruling request to the ESTV | 5,000 to 15,000 |
| Legal opinion: distribution, banking secrecy, data protection | 10,000 to 20,000 |

Not included: mainnet transaction fees, fees of the Zama Relayer for FHE projects, hosting, and any FINMA licensing costs.


## Phase 3: mainnet proof of concept

- Ethereum mainnet. For FHE-based projects, a Zama Relayer API key is required.
- Limited scope: own test assets or a small, informed group of participants, low amounts, documented exit plan.
- Emergency controls active (pause, freeze, revocation) and held by a multi-signature wallet.
- No real investor, client or personal data before Gate 2 is passed. If the pilot would make the operator a financial intermediary or require a FINMA licence, it stays on test assets until that is resolved.

**Gate 3:** public report of the results, with the limits stated as clearly as the achievements.
