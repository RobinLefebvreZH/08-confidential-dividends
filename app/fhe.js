// Encryption and decryption through the Zama Protocol on Sepolia.
//
// Wraps @zama-fhe/relayer-sdk 0.4.1 (BSD-3-Clause-Clear, Zama), the version required by Zama's
// Hardhat plugin used for the contract tests. Amounts are encrypted locally, with a proof that
// binds them to one contract and one sender. Decryption is a "user decryption": the Zama key
// management service re-encrypts the values for a temporary key pair, and only this process can
// read them. The account authorises it with an EIP-712 signature made by its own keystore through
// `cast`; no private key ever enters this process.

import { createInstance, SepoliaConfig } from '@zama-fhe/relayer-sdk/node';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ZERO_HANDLE = `0x${'0'.repeat(64)}`;
const DAYS = 1;

const hex = (bytes) => `0x${Buffer.from(bytes).toString('hex')}`;

export class ZamaClient {
  #instance; #cast; #grants = new Map();

  // `instance` is only passed by tests; normally the relayer SDK instance is created here.
  static async create({ rpcUrl, cast, instance }) {
    const client = new ZamaClient();
    client.#instance = instance ?? (await createInstance({ ...SepoliaConfig, network: rpcUrl }));
    client.#cast = cast;
    return client;
  }

  // Returns { handle, proof } as hex strings for a uint64 amount, bound to `contract` and `sender`.
  async encrypt64(contract, sender, amount) {
    const input = this.#instance.createEncryptedInput(contract, sender);
    input.add64(BigInt(amount));
    const { handles, inputProof } = await input.encrypt();
    return { handle: hex(handles[0]), proof: hex(inputProof) };
  }

  // One signature per account, contract and day, kept in memory only.
  async #grant(account, address, contract) {
    const key = `${account}:${contract.toLowerCase()}`;
    const cached = this.#grants.get(key);
    if (cached && cached.expires > Date.now()) return cached;
    const keypair = this.#instance.generateKeypair();
    const start = Math.floor(Date.now() / 1000);
    const typed = this.#instance.createEIP712(keypair.publicKey, [contract], start, DAYS);
    const dir = mkdtempSync(join(tmpdir(), 'cdv-'));
    try {
      const file = join(dir, 'typed.json');
      writeFileSync(file, JSON.stringify(typed, (_, v) => (typeof v === 'bigint' ? v.toString() : v)), { mode: 0o600 });
      const signature = await this.#cast.signTypedData(account, file);
      const grant = { keypair, signature, start, address, expires: Date.now() + 23 * 3600 * 1000 };
      this.#grants.set(key, grant);
      return grant;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // Decrypts several encrypted uint64 handles of one contract for `account`, in one request.
  // The contract's access list must allow `address` on each handle. Empty handles read as 0.
  async decryptMany(account, address, contract, handles) {
    const live = [...new Set(handles.filter((h) => h !== ZERO_HANDLE))];
    let out = {};
    if (live.length) {
      const g = await this.#grant(account, address, contract);
      out = await this.#instance.userDecrypt(
        live.map((handle) => ({ handle, contractAddress: contract })),
        g.keypair.privateKey,
        g.keypair.publicKey,
        g.signature.replace(/^0x/, ''),
        [contract],
        address,
        g.start,
        DAYS,
      );
    }
    return handles.map((h) => (h === ZERO_HANDLE ? 0n : BigInt(out[h])));
  }

  async decrypt64(account, address, contract, handle) {
    return (await this.decryptMany(account, address, contract, [handle]))[0];
  }
}
