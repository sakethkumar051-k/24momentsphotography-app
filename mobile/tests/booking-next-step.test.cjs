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
test('accepted zero-value quote unlocks progress and ignores stale payment reminders', () => {
  const free = {...booking,quotation:{status:'accepted',totalAmount:0},advance:{status:'requested',amount:150008}};
  const step = mod.exports.bookingNextStep(free, {...options,installments:[{status:'requested',amount:10000}]});
  assert.equal(step.key,'studio_working');
  assert.equal(step.action,null);
  assert.equal(mod.exports.bookingDashboardUnlocked(free),true);
});
test('dashboard access follows paid status and accepted zero quotes without treating missing prices as free', () => {
  assert.equal(typeof mod.exports.bookingDashboardUnlocked,'function');
  assert.equal(mod.exports.bookingDashboardUnlocked({...booking,paymentStatus:'paid'}),true);
  assert.equal(mod.exports.bookingDashboardUnlocked(booking),false);
  assert.equal(mod.exports.bookingDashboardUnlocked({...booking,quotation:{status:'accepted'}}),false);
  assert.equal(mod.exports.bookingDashboardUnlocked({...booking,quotation:{status:'sent',totalAmount:0}}),false);
});
test('free accepted booking payment summary does not claim cash received or request an advance', () => {
  const { screenHarness } = require('./screen-harness.cjs');
  const h=screenHarness('../app/(customer)/booking/[id]/index.tsx',{'../../../../lib/nextStep':mod.exports},['PaymentsSummary']);
  h.render({booking:{...booking,quotation:{status:'accepted',totalAmount:0},advance:{status:'requested',amount:150008}},installments:[]},'PaymentsSummary');
  assert.match(h.text(),/No payment due/);
  assert.doesNotMatch(h.text(),/due now|cash received/i);
});
