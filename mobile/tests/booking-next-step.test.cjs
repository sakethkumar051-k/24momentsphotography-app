const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const mod = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync(path.resolve(__dirname, '../lib/nextStep.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(mod, mod.exports);
const booking = { status:'confirmed', quotation:{status:'accepted',totalAmount:500025}, paymentStatus:'unpaid' };
const options = { installments:[], hasRated:false, photosCount:0 };
test('accepted quote awaits advance instructions instead of returning to draft', () => {
  assert.equal(mod.exports.bookingNextStep(booking, options).key, 'advance_waiting');
});
test('requested advance after acceptance exposes the actual next payment action', () => {
  const step = mod.exports.bookingNextStep({...booking, advance:{status:'requested',amount:150008}}, options);
  assert.equal(step.key, 'advance_requested');
  assert.equal(step.amountPaise, 150008);
  assert.equal(step.action, 'pay_studio_cash');
});
test('fully paid booking bypasses an unset or stale advance flag', () => {
  for (const advance of [undefined,{status:'requested',amount:150008}]) {
    const step = mod.exports.bookingNextStep({...booking, paymentStatus:'paid', advance, deliveryStatus:'released'}, options);
    assert.equal(step.key, 'photos_ready_rate');
    assert.equal(step.action, 'rate');
  }
});
test('sent quotation and cancelled booking keep their existing next actions', () => {
  assert.equal(mod.exports.bookingNextStep({...booking,quotation:{status:'sent'}}, options).key, 'quote_sent');
  assert.equal(mod.exports.bookingNextStep({...booking,status:'cancelled',advance:{status:'requested'}}, options).action, null);
});
