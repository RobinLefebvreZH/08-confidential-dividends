// The Zama client with a simulated relayer instance: the typed data handed to `cast` for signing,
// the decryption call, and the one-signature-per-day cache. No network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ZamaClient } from '../../app/fhe.js';

const TOKEN = `0x${'7'.repeat(40)}`;
const USER = `0x${'a'.repeat(40)}`;
const HANDLE = `0x${'1'.repeat(64)}`;

function fakeInstance(log) {
  return {
    createEncryptedInput(contract, user) {
      log.push(['input', contract, user]);
      const values = [];
      return {
        add64(v) { values.push(v); return this; },
        async encrypt() { log.push(['encrypt', values]); return { handles: [new Uint8Array(32).fill(0xab)], inputProof: new Uint8Array([1, 2, 3]) }; },
      };
    },
    generateKeypair() { return { publicKey: 'pub', privateKey: 'priv' }; },
    createEIP712(publicKey, contracts, start, days) {
      return { types: { EIP712Domain: [] }, primaryType: 'UserDecryptRequestVerification', domain: { chainId: 10901n }, message: { publicKey, contractAddresses: contracts, startTimestamp: BigInt(start), durationDays: BigInt(days) } };
    },
    async userDecrypt(pairs, priv, pub, signature, contracts, user, start, days) {
      log.push(['decrypt', pairs, priv, pub, signature, contracts, user, days]);
      return Object.fromEntries(pairs.map((p, i) => [p.handle, 42n + BigInt(i)]));
    },
  };
}

test('encrypts a uint64 amount bound to contract and sender, as hex', async () => {
  const log = [];
  const z = await ZamaClient.create({ cast: {}, instance: fakeInstance(log) });
  const r = await z.encrypt64(TOKEN, USER, 100);
  assert.deepEqual(log[0], ['input', TOKEN, USER]);
  assert.deepEqual(log[1], ['encrypt', [100n]]);
  assert.equal(r.handle, `0x${'ab'.repeat(32)}`);
  assert.equal(r.proof, '0x010203');
});

test('decryption is signed once per day by the keystore, never with a key in this process', async () => {
  const log = [];
  const signed = [];
  const cast = {
    async signTypedData(account, file) {
      const typed = JSON.parse(readFileSync(file, 'utf8'));
      signed.push({ account, typed });
      return `0x${'5'.repeat(130)}`;
    },
  };
  const z = await ZamaClient.create({ cast, instance: fakeInstance(log) });
  assert.equal(await z.decrypt64('pilot-holder-a', USER, TOKEN, HANDLE), 42n);
  assert.equal(await z.decrypt64('pilot-holder-a', USER, TOKEN, HANDLE), 42n);
  assert.equal(signed.length, 1);
  assert.equal(signed[0].account, 'pilot-holder-a');
  assert.equal(signed[0].typed.message.startTimestamp.constructor, String);
  const call = log.find((l) => l[0] === 'decrypt');
  assert.equal(call[4], '5'.repeat(130));
  assert.equal(call[6], USER);
  assert.equal(await z.decrypt64('pilot-holder-a', USER, TOKEN, `0x${'0'.repeat(64)}`), 0n);
});

test('several handles of one contract are decrypted in one request, empty handles read as zero', async () => {
  const log = [];
  const cast = { async signTypedData() { return `0x${'5'.repeat(130)}`; } };
  const z = await ZamaClient.create({ cast, instance: fakeInstance(log) });
  const H2 = `0x${'2'.repeat(64)}`;
  const ZERO = `0x${'0'.repeat(64)}`;
  assert.deepEqual(await z.decryptMany('company', USER, TOKEN, [HANDLE, ZERO, H2]), [42n, 0n, 43n]);
  const calls = log.filter((l) => l[0] === 'decrypt');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][1], [{ handle: HANDLE, contractAddress: TOKEN }, { handle: H2, contractAddress: TOKEN }]);
  assert.deepEqual(await z.decryptMany('company', USER, TOKEN, [ZERO]), [0n]);
  assert.equal(log.filter((l) => l[0] === 'decrypt').length, 1);
});
