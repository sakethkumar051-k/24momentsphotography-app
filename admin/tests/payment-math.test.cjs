const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const file = path.resolve(__dirname, '../lib/payment-math.ts');
const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const moduleUnderTest = { exports: {} };
new Function('module', 'exports', compiled)(moduleUnderTest, moduleUnderTest.exports);
const { paiseForInput, parseRupeesInput, weddingPaymentSummary } = moduleUnderTest.exports;

test('cash input keeps paise exact and rejects extra precision', () => {
  for (const paise of [1, 99, 12345, 18000000, 18000001]) {
    assert.equal(parseRupeesInput(paiseForInput(paise)), paise);
  }
  assert.equal(paiseForInput(12345), '123.45');
  for (const invalid of ['123.456', '-1', '1e3', '0', '0.00', '', 'abc']) {
    assert.equal(parseRupeesInput(invalid), null);
  }
});

test('wedding header and payment detail can use one settlement result', () => {
  const summary = weddingPaymentSummary({
    totalPaise: 18000000,
    advance: { status: 'paid', paidAmount: 5400000 },
    installments: [
      { status: 'paid', amount: 3600000 },
      { status: 'pending', amount: 9000000 },
    ],
  });
  assert.deepEqual(summary, {
    totalPaise: 18000000,
    advancePaise: 5400000,
    installmentsPaise: 3600000,
    receivedPaise: 9000000,
    outstandingPaise: 9000000,
    receivedPercent: 50,
  });
});
