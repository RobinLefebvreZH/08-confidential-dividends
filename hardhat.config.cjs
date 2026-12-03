// Tests of the distribution contract in Zama's local FHE simulator (mock mode), with the same
// compiler settings and tool versions as the audited CMTAT-Confidential v0.3.0.
require('@fhevm/hardhat-plugin');
require('@nomicfoundation/hardhat-chai-matchers');
require('@nomicfoundation/hardhat-ethers');

module.exports = {
  solidity: {
    version: '0.8.34',
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'prague' },
  },
  paths: { sources: './contracts/src', tests: './test/contracts', cache: './cache/hardhat', artifacts: './out/hardhat' },
};

// Optional: use a local solc 0.8.34 binary instead of downloading it (offline environments).
if (process.env.SOLC_PATH) {
  const { subtask } = require('hardhat/config');
  const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require('hardhat/builtin-tasks/task-names');
  subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args, hre, runSuper) => {
    if (args.solcVersion !== '0.8.34') return runSuper();
    return { compilerPath: process.env.SOLC_PATH, isSolcJs: false, version: '0.8.34', longVersion: '0.8.34+commit.80d5c536' };
  });
}
