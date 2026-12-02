import { test } from 'node:test';
import assert from 'node:assert/strict';
import { receiptKey } from '../src/lib/receipt-key.ts';

test('same receipt body reuses its idempotency key, a changed body gets a new one', () => {
  let n = 0; const next = () => `k${++n}`; const slot = { current: null };
  const body = { supplierName: 'A', note: '', items: [{ skuId: 1, quantity: 2, importPrice: 10 }] };
  assert.equal(receiptKey(slot, body, next), 'k1');
  assert.equal(receiptKey(slot, structuredClone(body), next), 'k1');
  assert.equal(receiptKey(slot, { ...body, note: 'x' }, next), 'k2');
  assert.equal(receiptKey(slot, body, next), 'k3');
});

test('default key is a canonical lowercase UUID', () => {
  const key = receiptKey({ current: null }, {});
  assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
});
