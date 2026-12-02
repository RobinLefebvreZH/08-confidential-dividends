import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { computeEntitlement, reconcile } from '../src/withholding.js';
import { buildDividendStatement, signStatement, verifyStatement } from '../src/statement.js';

test('worked example of the paper: 1,250 shares at CHF 2.40', () => {
  const e = computeEntitlement(1250n, 240n);
  assert.equal(e.gross, 300000n); // CHF 3,000.00
  assert.equal(e.tax, 105000n); //   CHF 1,050.00
  assert.equal(e.net, 195000n); //   CHF 1,950.00
});

test('rounding differences are borne by the company, never by holders', () => {
  // 1 share at CHF 0.01: 35 % of 1 centime rounds down to 0 for the holder.
  const holders = [computeEntitlement(1n, 1n), computeEntitlement(1n, 1n)];
  const r = reconcile(holders);
  assert.equal(r.totalWithheld, 0n);
  assert.equal(r.taxOnTotal, 1n); // 0.7 centime rounded half up
  assert.equal(r.companyTopUp, 1n);
  assert.equal(r.totalGross, r.totalWithheld + r.totalNet);
});

test('rejects floating point amounts', () => {
  assert.throws(() => computeEntitlement(1250, 240n));
});

test('signed statement verifies and detects tampering', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const entitlement = computeEntitlement(1250n, 240n);
  const doc = buildDividendStatement({
    company: { name: 'Example AG', uid: 'CHE-000.000.000' },
    security: { name: 'Registered share' },
    holderAddress: '0x1111111111111111111111111111111111111111',
    recordDate: '2027-05-10', paymentDate: '2027-05-14',
    shares: 1250n, dividendPerShareMinor: 240n, currency: 'CHF', entitlement,
  });
  const signed = signStatement(doc, privateKey);
  assert.equal(verifyStatement(signed, publicKey), true);
  assert.equal(verifyStatement({ ...signed, document: { ...doc, netMinor: '300000' } }, publicKey), false);
});
