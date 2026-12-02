# Contracts

No custom token contract is written. Each pilot deploys the audited **CMTAT-Confidential** library of the Capital Markets and Technology Association, in two variants kept side by side:

| Variant | Commit | Status | Use |
|---|---|---|---|
| `v0.3.0` (default) | `463087c` | Audited by OpenZeppelin ([report](https://www.openzeppelin.com/news/cmtat-confidential-audit)) | Sepolia pilot, and the only candidate for mainnet |
| `v1.0.0` | `285ed93` | Audit status not confirmed | Sepolia only, to compare behaviour and prepare an upgrade |

Both are vendored as git submodules under `contracts/vendor/` (see `versions.json`). The constructor is identical in both variants (name, symbol, contract URI, decimals, admin, extra information), so one parameter file serves both: copy `deployment.sepolia.example.json` and change `variant`.

Network: Ethereum Sepolia, where the Zama Protocol (FHEVM) is deployed; Ethereum mainnet later, which requires a Zama Relayer API key. Contract addresses of the Zama Protocol: https://docs.zama.org/protocol/protocol-apps/addresses

Deployment scripts are the first task of the Sepolia pilot ([docs/PILOT.md](../docs/PILOT.md)). They will use the toolchain shipped with each vendored variant, so that the audited code is compiled exactly as audited.

Licence of the vendored code: MPL-2.0. It is used unmodified.
