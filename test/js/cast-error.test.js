import { test } from 'node:test';
import assert from 'node:assert/strict';
import { castError, priorityFee } from '../../app/cast.js';

test('cast errors show the real cause, not a trailing warning, and never the RPC URL', () => {
  const url = 'https://eth-sepolia.g.alchemy.com/v2/SECRET-KEY';
  const stderr = `Error: server returned an error response from ${url}: insufficient funds\nWarning: Failed to load .env: invalid syntax\n`;
  const msg = castError(stderr, url);
  assert.match(msg, /^Error: server returned an error response/);
  assert.ok(!msg.includes('SECRET-KEY'));
  assert.equal(castError('Warning: only a warning\n', url), 'cast failed');
  assert.equal(castError('', url), 'cast failed');
});

test('every transaction carries a minimum priority fee, overridable', () => {
  assert.equal(priorityFee({}), '10000');
  assert.equal(priorityFee({ TX_PRIORITY_FEE_WEI: '50000' }), '50000');
  assert.equal(priorityFee({ TX_PRIORITY_FEE_WEI: '1e9' }), '10000');
});
