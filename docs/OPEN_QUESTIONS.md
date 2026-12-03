# Open questions and bottlenecks

This list is meant to be read before each milestone. Items are removed only when answered with a source.

## Legal

- Does the ESTV accept per-holder rounding down with the company bearing the difference? An advance ruling is advisable.
- Valuation and timing of a distribution paid in a CHF stablecoin rather than in CHF: advance ruling needed.
- Is the signed statement sufficient evidence for cantonal tax authorities and for treaty refunds abroad?
- A confidential ledger makes dividend-stripping patterns harder to observe publicly. The company keeps the full history for the ESTV; is that enough for the right-of-use test?

## Technical

- **Record date by pause.** Share transfers stop for the whole claim period. An encrypted snapshot would avoid that, but it is not in the audited CMTAT-Confidential scope and would have to be designed and audited.
- **Observer slot.** Opting in uses the holder's only personal observer slot on the share token. A dedicated access grant for distributions would be cleaner; to raise with the CMTA.
- **Underfunding.** A claim made before the company has funded enough is paid zero and cannot be repeated. The pilot shows the amount owed; a production version needs either a funding check before opening claims or a second, top-up claim.
- **Cost per holder.** Each claim is one transaction with about fifteen encrypted operations, including the payment. Zama caps the encrypted work per transaction; the first claims on Sepolia will show the margin. A few hundred holders are fine; thousands would call for batching and a fee budget.
- **Which confidential CHF stablecoin**, and under which FINMA status of its issuer?
- **Hardhat 2 advisories.** The test tools carry known advisories without a fix in Hardhat 2. Moving to Hardhat 3 depends on Zama's plugin supporting it.

## Common to all six projects

- **Audit before any real use.** Own code is small on purpose so that a Swiss audit stays affordable, but it has not been audited.
- **Legislation moves.** The legal texts in `LEGAL_BASIS.md` are dated. Re-check them on Fedlex and EUR-Lex before relying on them.
- **No personal data in this repository, ever,** including in tests, issues and pull requests.
- **Terms under Swiss law.** A choice of law and forum binds a person only if it was agreed. Publishing terms next to an open-source licence may not bind every user, in particular consumers and users domiciled in the EU or EFTA, where international conventions can apply. To be confirmed in the legal opinion of Phase 2.
- **Authorities.** No contact yet. Usual routes: an advance tax ruling requested in writing from the ESTV; the FDPIC for data protection questions; for Lex Koller, the authority designated by the canton where the property lies; FINMA's FinTech desk for licensing questions. Ideally through the law firm that writes the Phase 2 opinion.
- **Mainnet and licensing.** Running a pilot with third-party participants or assets can make the operator a financial intermediary under the AMLA or require a FINMA licence. The pilot stays on own test assets until this is clarified.
- **Attribution.** Apache-2.0 allows commercial reuse. It protects authorship through the NOTICE file, the ban on using the author's name for endorsement, and Swiss moral rights (Art. 9 URG). A clause forbidding sale outright would make the project no longer open source.
