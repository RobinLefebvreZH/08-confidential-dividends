// Calls to Sepolia through Foundry's `cast`. No signing code lives here: `cast` signs with the
// encrypted Foundry keystores. Each keystore password is passed as a file path (owner-only file in
// a private temporary folder, deleted when the interface stops), never as an argument, because
// process arguments are visible to other users of the machine. Commands run without a shell.

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

// The most useful line of cast's error output: Foundry may print warnings (for example about
// .env) after the actual error, so lines starting with "Warning" are skipped. The RPC URL, which
// contains an API key, is removed.
export function castError(stderr, rpcUrl) {
  const lines = String(stderr || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const pick = lines.find((l) => /^error/i.test(l)) ?? lines.filter((l) => !/^warning/i.test(l)).pop() ?? 'cast failed';
  return rpcUrl ? pick.split(rpcUrl).join('[rpc]') : pick;
}

// Minimum priority fee (tip) in wei on every transaction, so that none sits unmined when the base
// fee rises. The node still estimates the rest of the fee. Override with TX_PRIORITY_FEE_WEI.
export function priorityFee(env = process.env) {
  const v = env.TX_PRIORITY_FEE_WEI;
  return /^[0-9]+$/.test(v ?? '') ? v : '10000';
}

export class Cast {
  #rpcUrl; #passwordFiles; #cast;

  constructor({ rpcUrl, passwordFiles = {}, cast = 'cast' }) {
    if (!rpcUrl) throw new Error('SEPOLIA_RPC_URL is required');
    this.#rpcUrl = rpcUrl;
    this.#passwordFiles = passwordFiles;
    this.#cast = cast;
  }

  // Errors from execFile repeat the whole command line, which contains the RPC URL and its key.
  async #run(args, timeout) {
    try {
      return (await exec(this.#cast, args, { timeout, maxBuffer: 4 * 1024 * 1024 })).stdout;
    } catch (err) {
      throw new Error(castError(err.stderr, this.#rpcUrl));
    }
  }

  #keystore(account) {
    const file = this.#passwordFiles[account];
    if (!file) throw new Error(`No keystore password for ${account}`);
    return ['--account', account, '--password-file', file];
  }

  async address(account) {
    return (await this.#run(['wallet', 'address', ...this.#keystore(account)], 60_000)).trim();
  }

  // EIP-712 signature with the keystore, used to authorise a user decryption with the Zama KMS.
  async signTypedData(account, typedDataFile) {
    return (await this.#run(['wallet', 'sign', '--data', '--from-file', typedDataFile, ...this.#keystore(account)], 60_000)).trim();
  }

  async call(to, signature, args = []) {
    if (!ADDRESS.test(to)) throw new Error('Invalid contract address');
    return (await this.#run(['call', to, signature, ...args.map(String), '--rpc-url', this.#rpcUrl], 60_000)).trim();
  }

  async blockNumber() {
    return (await this.#run(['block-number', '--rpc-url', this.#rpcUrl], 60_000)).trim();
  }

  // Sends one transaction and waits for its receipt. Returns the transaction hash.
  async send(account, to, signature, args = []) {
    if (!ADDRESS.test(to)) throw new Error('Invalid contract address');
    const out = await this.#run(['send', to, signature, ...args.map(String), '--rpc-url', this.#rpcUrl, ...this.#keystore(account), '--priority-gas-price', priorityFee(), '--json'], 180_000);
    const receipt = JSON.parse(out);
    if (receipt.status !== '0x1') throw new Error(`Transaction failed: ${receipt.transactionHash}`);
    return receipt.transactionHash;
  }

  // Deploys a contract from its compiled bytecode and waits for the receipt. Returns
  // { tx, address }. Options come before --create, as cast requires.
  async deploy(account, bytecode, constructorSig, args = []) {
    if (!/^0x[0-9a-fA-F]+$/.test(bytecode)) throw new Error('Invalid bytecode');
    const out = await this.#run(['send', '--rpc-url', this.#rpcUrl, ...this.#keystore(account), '--priority-gas-price', priorityFee(), '--json', '--create', bytecode, constructorSig, ...args.map(String)], 300_000);
    const receipt = JSON.parse(out);
    if (receipt.status !== '0x1' || !ADDRESS.test(receipt.contractAddress ?? '')) throw new Error(`Deployment failed: ${receipt.transactionHash}`);
    return { tx: receipt.transactionHash, address: receipt.contractAddress };
  }
}

// `cast call` prints numbers as "123 [1.23e2]"; keep the exact integer.
export function firstInt(output) {
  const m = String(output).match(/^\s*(\d+)/);
  if (!m) throw new Error('Unexpected output from cast');
  return BigInt(m[1]);
}
