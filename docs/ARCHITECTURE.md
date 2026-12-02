# Architecture

## Flow

1. The general meeting resolves the dividend; the company publishes the dividend per share and the record date.
2. The share token takes a snapshot of encrypted balances at the record date.
3. A distribution contract computes, for each holder, encrypted gross, tax and net with the arithmetic fixed in `src/withholding.js`.
4. The company funds the contract with the total net amount in a confidential CHF stablecoin and pays the total tax to the ESTV in CHF.
5. Each holder claims its net amount confidentially and receives a signed statement; only the statement's digest is anchored.

## Who decrypts what

| Party | Per-holder amounts | Totals |
|---|---|---|
| Holder | Its own | No |
| Company (registrar role) | All | Yes |
| ESTV | On request, from the company | Yes, through the return |
| Public | No | Optional (total gross) |

## Rounding

Tax is rounded down per holder, so that no holder is ever over-taxed. The company's liability is computed on the total and any difference is paid by the company. This rule is a proposal and must be confirmed with the ESTV.

Full legal texts: [LEGAL_BASIS.md](LEGAL_BASIS.md). Open points: [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).
