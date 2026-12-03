# Contracts

Only one contract is own code: [`src/ConfidentialDividend.sol`](src/ConfidentialDividend.sol), about 160 lines, not audited. Every token is the audited **CMTAT-Confidential** library of the Capital Markets and Technology Association:

| Variant | Commit | Status | Use |
|---|---|---|---|
| `v0.3.0` (default) | `463087c` | Audited by OpenZeppelin ([report](https://www.openzeppelin.com/news/cmtat-confidential-audit)) | Share token of the 07 pilot; test CHF of this pilot (light variant) |
| `v1.0.0` | `285ed93` | Audit status not confirmed | Kept for comparison, not deployed |

Both are vendored as git submodules under `contracts/vendor/` (see `versions.json`) and used unmodified. `npm run setup:contracts` fetches them with their own libraries.

Compiler settings are those of the audited library: solc 0.8.34, optimizer 200 runs, EVM prague. Foundry (`foundry.toml`) builds and deploys; Hardhat (`hardhat.config.cjs`) runs the tests in Zama's FHE simulator, because that simulator exists only as a Hardhat plugin. Both resolve `@fhevm/solidity` and OpenZeppelin from `node_modules`, at the versions the library pins.

`src/test/VendorTokens.sol` only makes the two vendored tokens available to the tests.

Network: Ethereum Sepolia, where the Zama Protocol is deployed. Contract addresses of the Zama Protocol: https://docs.zama.org/protocol/protocol-apps/addresses/testnet/sepolia

Licence of the vendored code: MPL-2.0.
