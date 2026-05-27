// node:test runner — `node --test admin/tests/payment-math.test.mjs`
//
// Pure-JS smoke tests of the discount/balance math. We test the compiled JS
// so we don't need ts-node; the build step ensures the .ts source matches.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

// Use ts-node loader if available, else fall back to importing the built
// version. We compile the TS to JS in a temp dir for the test runner.
const moduleUrl = new URL('../lib/payment-math.ts', import.meta.url);

let payment;
try {
  // Node 23 supports `--experimental-strip-types`; if not, ts-blank-space.
  payment = await import(moduleUrl.href);
} catch (err) {
  console.error('Could not import payment-math; run `node --experimental-strip-types --test`');
  throw err;
}

const { computeDiscount, computeBalance, discountConsistentWithAdvance } = payment;

// ─── computeDiscount ────────────────────────────────────────

test('flat-amount discount', () => {
  const out = computeDiscount({ preTotalPaise: 100_00, amountPaise: 25_00 });
  assert.deepEqual(out, {
    ok: true,
    discountPaise: 2500,
    newTotalPaise: 7500,
  });
});

test('percent-based discount rounds to nearest paise', () => {
  // 10% of 99,99,99 paise → 9,99,99.9 → 9,99,9.9... rounds to 999_999 paise (9999.99 rupees)
  const out = computeDiscount({ preTotalPaise: 99_99_99, percent: 10 });
  assert.equal(out.ok, true);
  assert.equal(out.discountPaise, Math.round((99_99_99 * 10) / 100));
  assert.equal(out.newTotalPaise, 99_99_99 - out.discountPaise);
});

test('100% discount produces zero total', () => {
  const out = computeDiscount({ preTotalPaise: 50_00, percent: 100 });
  assert.equal(out.ok, true);
  assert.equal(out.newTotalPaise, 0);
});

test('rejects discount when no quotation', () => {
  const out = computeDiscount({ preTotalPaise: 0, amountPaise: 100 });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'no_quotation');
});

test('rejects when neither amount nor percent given', () => {
  const out = computeDiscount({ preTotalPaise: 100_00 });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'no_amount');
});

test('rejects negative amount', () => {
  const out = computeDiscount({ preTotalPaise: 100_00, amountPaise: -1 });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'negative');
});

test('rejects discount larger than total', () => {
  const out = computeDiscount({ preTotalPaise: 100_00, amountPaise: 200_00 });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'exceeds_total');
});

test('amount takes precedence over percent if both given', () => {
  const out = computeDiscount({
    preTotalPaise: 100_00,
    amountPaise: 10_00,
    percent: 50, // would be 50_00 if used
  });
  assert.equal(out.ok, true);
  assert.equal(out.discountPaise, 1000);
});

// ─── computeBalance ────────────────────────────────────────

test('balance = total − advance', () => {
  assert.equal(computeBalance(100_00, 30_00), 70_00);
});

test('balance floors at zero (over-paid advance)', () => {
  assert.equal(computeBalance(50_00, 100_00), 0);
});

test('balance with no advance equals total', () => {
  assert.equal(computeBalance(100_00, 0), 100_00);
});

// ─── discountConsistentWithAdvance ────────────────────────

test('discount consistent if newTotal ≥ advance paid', () => {
  assert.equal(discountConsistentWithAdvance(70_00, 50_00), true);
  assert.equal(discountConsistentWithAdvance(50_00, 50_00), true); // equal is OK
});

test('discount inconsistent if newTotal < advance paid', () => {
  // Customer paid 60K advance; new discounted total of 50K means we owe them 10K
  assert.equal(discountConsistentWithAdvance(50_00, 60_00), false);
});

// ─── Real-world scenarios ────────────────────────────────

test('real flow: ₹3L quote → 10% discount → ₹50K advance still consistent', () => {
  const total = 3_00_000_00; // ₹3,00,000 in paise
  const advance = 50_000_00; // ₹50,000

  const d = computeDiscount({ preTotalPaise: total, percent: 10 });
  assert.equal(d.ok, true);
  assert.equal(d.discountPaise, 30_000_00); // ₹30,000 off
  assert.equal(d.newTotalPaise, 2_70_000_00); // ₹2.7L
  assert.equal(discountConsistentWithAdvance(d.newTotalPaise, advance), true);

  const balance = computeBalance(d.newTotalPaise, advance);
  assert.equal(balance, 2_20_000_00); // ₹2.2L still due
});

test('real flow: discount cant push total below advance already paid', () => {
  const total = 1_00_000_00;
  const advance = 90_000_00; // already paid almost everything

  // Try to apply a 50% discount → new total 50K, but customer paid 90K.
  // Studio would owe a refund — system should refuse.
  const d = computeDiscount({ preTotalPaise: total, percent: 50 });
  assert.equal(d.ok, true);
  assert.equal(discountConsistentWithAdvance(d.newTotalPaise, advance), false);
});
