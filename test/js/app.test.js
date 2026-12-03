// Workflow and interface with simulated contracts and a simulated Zama client: funding, record
// date, opt-in and claim, who may decrypt what, totals and reconciliation, signed statements,
// request protection. The simulated dividend contract uses the reference model, so these tests
// cover the interface, not the contract (see test/contracts for the contract under FHE).
// Synthetic data only, no network.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPublicKey } from 'node:crypto';
import { request } from 'node:http';
import { Store } from '../../app/store.js';
import { DividendService, rappenOf } from '../../app/service.js';
import { createApp } from '../../app/server.js';
import { loadDeployment } from '../../app/deployment.js';
import { computeEntitlement } from '../../src/withholding.js';
import { verifyStatement } from '../../src/statement.js';

const COMPANY = '0x73B0134a20878907aE646ae7445D4A9BbD19790B';
const A = '0xD629Fe69B0a3B8Fce5f190f690B3E8E81179cBf9';
const B = '0x94620CC4104Bb58dc74Eb3cAe43f1A2F31c30A60';
const SHARES = `0x${'5'.repeat(40)}`;
const CHF = `0x${'c'.repeat(40)}`;
const DIVIDEND = `0x${'d'.repeat(40)}`;
const ZERO = `0x${'0'.repeat(64)}`;
const ZERO_ADDRESS = `0x${'0'.repeat(40)}`;
const DPS = 240n;
const ACCOUNTS = { company: COMPANY, a: A, b: B };

// Clear values behind handles, with an access list per handle.
class FakeChain {
  n = 0; values = {}; acl = {}; sent = [];
  paused = false; claimsOpen = false; recordTime = 0n; claimCount = 0n;
  shares = { [A]: 1250n, [B]: 30n }; observer = {}; claimed = {}; ent = {};
  chf = { [COMPANY]: 0n, [A]: 0n, [B]: 0n }; operator = false; totals = [ZERO, ZERO, ZERO]; sums = [0n, 0n, 0n];
  #handle(value, ...readers) {
    const h = `0x${(++this.n).toString(16).padStart(64, '0')}`;
    this.values[h] = value;
    this.acl[h] = new Set(readers.map((r) => r.toLowerCase()));
    return h;
  }
  async call(to, sig, args = []) {
    const [x, y] = args;
    if (to === SHARES && sig.startsWith('paused')) return String(this.paused);
    if (to === SHARES && sig.startsWith('observer')) return this.observer[x] ?? ZERO_ADDRESS;
    if (to === DIVIDEND && sig.startsWith('claimsOpen')) return String(this.claimsOpen);
    if (to === DIVIDEND && sig.startsWith('recordTime')) return `${this.recordTime}`;
    if (to === DIVIDEND && sig.startsWith('claimCount')) return `${this.claimCount}`;
    if (to === DIVIDEND && sig.startsWith('claimed')) return String(!!this.claimed[x]);
    if (to === DIVIDEND && sig.startsWith('entitlementOf')) return (this.ent[x] ?? [ZERO, ZERO, ZERO, ZERO]).join('\n');
    if (to === DIVIDEND && sig.startsWith('totals')) return this.totals.join('\n');
    if (to === CHF && sig.startsWith('isOperator')) return String(x === COMPANY && y === DIVIDEND && this.operator);
    if (to === CHF && sig.startsWith('confidentialBalanceOf')) return this.#handle(this.chf[x], x);
    throw new Error(`unexpected call ${sig}`);
  }
  async blockNumber() { return '12345'; }
  async send(account, to, sig, args = []) {
    const from = ACCOUNTS[account];
    this.sent.push({ account, to, sig });
    if (to === CHF && sig.startsWith('mint')) this.chf[args[0]] += BigInt(this.pending);
    else if (to === CHF && sig.startsWith('setOperator')) this.operator = true;
    else if (to === SHARES && sig === 'pause()') this.paused = true;
    else if (to === SHARES && sig === 'unpause()') this.paused = false;
    else if (to === SHARES && sig.startsWith('setObserver')) { if (args[0] !== from) throw new Error('Unauthorized'); this.observer[args[0]] = args[1]; }
    else if (to === DIVIDEND && sig === 'openClaims()') { if (!this.paused || this.recordTime) throw new Error('revert'); this.claimsOpen = true; this.recordTime = 1764590400n; }
    else if (to === DIVIDEND && sig === 'closeClaims()') this.claimsOpen = false;
    else if (to === DIVIDEND && sig === 'claim()') {
      if (!this.claimsOpen || this.claimed[from] || this.observer[from] !== DIVIDEND) throw new Error('revert');
      this.claimed[from] = true; this.claimCount += 1n;
      const e = computeEntitlement(this.shares[from], DPS);
      const paid = this.operator && this.chf[COMPANY] >= e.net ? e.net : 0n;
      this.chf[COMPANY] -= paid; this.chf[from] += paid;
      this.ent[from] = [e.gross, e.tax, e.net, paid].map((v) => this.#handle(v, from, COMPANY));
      [e.gross, e.tax, paid].forEach((v, i) => { this.sums[i] += v; });
      this.totals = this.sums.map((v) => this.#handle(v, COMPANY));
    } else throw new Error(`unexpected send ${sig}`);
    return `0x${String(this.sent.length).padStart(64, '0')}`;
  }
}

class FakeFhe {
  constructor(chain) { this.chain = chain; }
  async encrypt64(contract, sender, amount) { this.chain.pending = amount; return { handle: `0x${'e'.repeat(64)}`, proof: '0x01' }; }
  async decryptMany(account, address, contract, handles) {
    return handles.map((h) => {
      if (h === ZERO) return 0n;
      if (!this.chain.acl[h]?.has(address.toLowerCase())) throw new Error('not allowed to decrypt');
      return this.chain.values[h];
    });
  }
}

async function start() {
  const chain = new FakeChain();
  const dir = mkdtempSync(join(tmpdir(), 'cdv-test-'));
  const service = new DividendService({
    cast: chain, fhe: new FakeFhe(chain), store: new Store(dir), dividendPerShare: DPS,
    contracts: { shares: SHARES, chf: CHF, dividend: DIVIDEND },
    company: { name: 'Company', account: 'company', address: COMPANY },
    holders: [{ name: 'Holder A', account: 'a', address: A }, { name: 'Holder B', account: 'b', address: B }],
    companyInfo: { name: 'Pilot company (synthetic)', uid: 'CHE-000.000.000' },
  });
  const app = createApp({ service });
  const port = await app.listen(0);
  const call = async (path, body, headers = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'X-Session-Token': app.token, 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { app, call, chain, dir, port };
}

test('fund, close the register, claim, read own figures, reconcile, sign, end', async () => {
  const { app, call, chain, dir } = await start();
  try {
    assert.match((await call(`/api/holders/${A}/claim`, {})).body.blocked, /not open/);
    assert.equal((await call('/api/fund', { amount: '5000' })).body.txs.length, 2);
    assert.equal((await call('/api/fund', { amount: '0.50' })).body.txs.length, 1);
    assert.equal(chain.chf[COMPANY], 500050n);

    assert.equal((await call('/api/open', {})).body.txs.length, 2);
    assert.match((await call('/api/open', {})).body.blocked, /already been opened/);
    assert.equal((await call('/api/status')).body.phase, 'claims open');

    assert.equal((await call(`/api/holders/${A}/claim`, {})).body.txs.length, 2);
    assert.match((await call(`/api/holders/${A}/claim`, {})).body.blocked, /already claimed/);
    await call(`/api/holders/${B}/claim`, {});

    // The worked example of the paper: 1,250 shares at CHF 2.40.
    assert.deepEqual((await call(`/api/holders/${A}/figures`, {})).body,
      { shares: '1250', gross: '300000', tax: '105000', net: '195000', paid: '195000', balance: '195000' });

    const t = (await call('/api/totals', {})).body;
    assert.equal(t.gross, '307200');
    assert.equal(t.withheld, '107520');
    assert.equal(t.paid, '199680');
    assert.equal(t.unpaid, '0');
    assert.equal(t.companyBalance, String(500050n - 199680n));

    const pub = (await call('/api/status')).body;
    assert.ok(pub.holders.every((h) => h.optedIn && h.claimed && !('net' in h)));

    const s = (await call(`/api/holders/${A}/statement`, {})).body;
    assert.equal(s.signed.document.netMinor, '195000');
    assert.equal(s.signed.document.withholdingTaxMinor, '105000');
    assert.equal(s.signed.document.recordDate, '2025-12-01');
    assert.equal(verifyStatement(s.signed, createPublicKey(s.publicKeyPem)), true);
    assert.equal((await call('/api/statements')).body.length, 1);
    assert.equal(statSync(join(dir, 'company-ed25519.pem')).mode & 0o777, 0o600);

    assert.equal((await call('/api/end', {})).body.txs.length, 2);
    assert.equal(chain.paused, false);
    assert.equal((await call('/api/status')).body.phase, 'ended');
    assert.match((await call('/api/end', {})).body.blocked, /Nothing to do/);
  } finally { await app.close(); }
});

test('an underfunded payment records zero paid and the totals show what is owed', async () => {
  const { app, call } = await start();
  try {
    await call('/api/fund', { amount: '10' });
    await call('/api/open', {});
    await call(`/api/holders/${A}/claim`, {});
    const f = (await call(`/api/holders/${A}/figures`, {})).body;
    assert.equal(f.net, '195000');
    assert.equal(f.paid, '0');
    assert.equal((await call('/api/totals', {})).body.unpaid, '195000');
  } finally { await app.close(); }
});

test("a holder with another observer is not opted in without its own decision", async () => {
  const { app, call, chain } = await start();
  try {
    chain.observer[A] = `0x${'9'.repeat(40)}`;
    await call('/api/open', {});
    assert.match((await call(`/api/holders/${A}/claim`, {})).body.blocked, /another observer/);
    assert.equal(chain.sent.filter((s) => s.account === 'a').length, 0);
  } finally { await app.close(); }
});

test("nobody decrypts another holder's figures; the company reads all of them", async () => {
  const { app, chain } = await start();
  await app.close();
  const fhe = new FakeFhe(chain);
  await chain.send('company', SHARES, 'pause()');
  await chain.send('company', DIVIDEND, 'openClaims()');
  chain.observer[A] = DIVIDEND;
  await chain.send('a', DIVIDEND, 'claim()');
  await assert.rejects(fhe.decryptMany('b', B, DIVIDEND, chain.ent[A]), /not allowed/);
  assert.deepEqual(await fhe.decryptMany('company', COMPANY, DIVIDEND, chain.ent[A]), [300000n, 105000n, 195000n, 0n]);
});

test('amounts are read as CHF with at most two decimals, without floats', () => {
  assert.equal(rappenOf('1250.5'), 125050n);
  assert.equal(rappenOf('0.01'), 1n);
  assert.equal(rappenOf('1000000'), 100000000n);
  for (const bad of ['0', '0.00', '-1', '1.234', '1e3', 'abc', '1000000.01', '', '1,5']) assert.throws(() => rappenOf(bad));
});

test('invalid amounts and unknown holders are refused before anything is sent', async () => {
  const { app, call, chain } = await start();
  try {
    for (const amount of ['0', '-1', '1.234', 'abc', 10_000_000_000]) assert.equal((await call('/api/fund', { amount })).status, 400);
    assert.equal((await call(`/api/holders/0x${'9'.repeat(40)}/claim`, {})).status, 400);
    assert.equal(chain.sent.length, 0);
  } finally { await app.close(); }
});

test('requests without the session token, or for another host, are refused', async () => {
  const { app, call, port } = await start();
  try {
    assert.equal((await call('/api/status', undefined, { 'X-Session-Token': 'x' })).status, 403);
    const status = await new Promise((resolve, reject) => {
      request({ host: '127.0.0.1', port, path: '/api/status', headers: { Host: 'evil.example', 'X-Session-Token': app.token } }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject).end();
    });
    assert.equal(status, 421);
  } finally { await app.close(); }
});

test('the deployment record is taken from the forge broadcast once, then kept', () => {
  const root = mkdtempSync(join(tmpdir(), 'cdv-dep-'));
  assert.throws(() => loadDeployment(root, {}), /No deployment found/);
  mkdirSync(join(root, 'broadcast', 'Deploy.s.sol', '11155111'), { recursive: true });
  writeFileSync(join(root, 'broadcast', 'Deploy.s.sol', '11155111', 'run-latest.json'), JSON.stringify({
    transactions: [
      { transactionType: 'CREATE', contractName: 'CMTATConfidentialLite', contractAddress: CHF },
      { transactionType: 'CREATE', contractName: 'ConfidentialDividend', contractAddress: DIVIDEND },
    ],
    receipts: [{ contractAddress: CHF, status: '0x1' }],
  }));
  assert.throws(() => loadDeployment(root, { SHARE_REGISTER_ADDRESS: SHARES }), /dividend missing: not mined/);
  const run = join(root, 'broadcast', 'Deploy.s.sol', '11155111', 'run-latest.json');
  const rec = JSON.parse(readFileSync(run, 'utf8'));
  rec.receipts.push({ contractAddress: DIVIDEND, status: '0x1' });
  writeFileSync(run, JSON.stringify(rec));
  assert.throws(() => loadDeployment(root, {}), /shareRegister/);
  const d = loadDeployment(root, { SHARE_REGISTER_ADDRESS: SHARES });
  assert.deepEqual(d.contracts, { shareRegister: SHARES, testChf: CHF, dividend: DIVIDEND });
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'deployments', 'sepolia.json'), 'utf8')), d);
});
