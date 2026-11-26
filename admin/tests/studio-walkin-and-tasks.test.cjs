const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { serverFlow } = require('./helpers/server-flow.cjs');

function load(file) {
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const moduleObject = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(require, moduleObject, moduleObject.exports);
  return moduleObject.exports;
}

test('studio can record that a walk-in customer agreed to the booking quote', async () => {
  const h = serverFlow({
    'users/admin': { role: 'admin', isActive: true },
    'bookings/b1': { status: 'confirmed', customerId: 'walkin_123', customerName: 'Ravi', quotation: { status: 'sent', version: 1, totalAmount: 1500000 } },
  });
  await h.handler('acceptBookingQuotation')({ bookingId: 'b1', expectedVersion: 1 }, 'admin');
  const quote = h.records.get('bookings/b1').quotation;
  assert.equal(quote.status, 'accepted');
  assert.equal(quote.acceptedBy, 'studio');
  assert.equal(h.notices.length, 0, 'the studio is not notified about its own action');
});

test('studio can record that a walk-in couple agreed to the wedding quote', async () => {
  const h = serverFlow({
    'users/admin': { role: 'admin', isActive: true },
    'weddings/w1': { status: 'quotation_sent', customerId: 'walkin_9', customerName: 'Aisha', quotation: { status: 'sent', version: 1, totalAmount: 100 } },
  });
  await h.handler('acceptQuotation')({ weddingId: 'w1', expectedVersion: 1 }, 'admin');
  assert.equal(h.records.get('weddings/w1').status, 'quotation_accepted');
  assert.equal(h.records.get('weddings/w1').quotation.acceptedBy, 'studio');
});

test('another customer still cannot accept a quote that is not theirs', async () => {
  const h = serverFlow({
    'users/other': { role: 'customer', isActive: true },
    'bookings/b1': { status: 'confirmed', customerId: 'customer', quotation: { status: 'sent', version: 1 } },
  });
  await assert.rejects(h.handler('acceptBookingQuotation')({ bookingId: 'b1', expectedVersion: 1 }, 'other'), /Not your booking/);
});

test('Home lists one next step per open job, actions before waiting items', () => {
  const { studioTasks } = load('../lib/studio-tasks.ts');
  const tasks = studioTasks([
    { id: 'quote-sent', customerName: 'Waiting', status: 'confirmed', quotation: { status: 'sent' } },
    { id: 'new', customerName: 'New', status: 'pending' },
    { id: 'advance', customerName: 'Advance', status: 'confirmed', quotation: { status: 'accepted' }, advance: { status: 'not_requested' } },
    { id: 'crew', customerName: 'Crew', status: 'confirmed', quotation: { status: 'accepted' }, advance: { status: 'paid' } },
    { id: 'shot', customerName: 'Shot', status: 'completed' },
    { id: 'done', customerName: 'Done', status: 'delivered', paymentStatus: 'paid' },
    { id: 'gone', customerName: 'Gone', status: 'cancelled' },
  ], [
    { id: 'w1', brideName: 'A', groomName: 'B', status: 'active' },
    { id: 'w2', brideName: 'C', groomName: 'D', status: 'active' },
  ], [
    { weddingId: 'w1', status: 'scheduled', brideSide: { photographerIds: [] } },
    { weddingId: 'w2', status: 'scheduled', groomSide: { photographerIds: ['p1'] } },
  ]);
  const ids = tasks.map(task => task.id);
  assert.deepEqual(ids.slice(0, 1), ['b-new']);
  assert.ok(ids.includes('b-advance') && ids.includes('b-crew') && ids.includes('b-shot') && ids.includes('w-w1'));
  assert.ok(!ids.includes('b-done') && !ids.includes('b-gone') && !ids.includes('w-w2'));
  assert.equal(ids.at(-1), 'b-quote-sent', 'items waiting on the customer come last');
  assert.equal(tasks.find(task => task.id === 'b-crew').action, 'Choose team');
});

test('labels never show raw stored values', () => {
  const source = fs.readFileSync(path.join(__dirname, '../lib/labels.ts'), 'utf8')
    .replace(/import[^;]+;/, "const PROGRESS_STAGE_LABELS = { data_first_copy: 'First copy completed' }; const ALBUM_STAGE_LABELS = {}; const DISK_DELIVERY_STAGE_LABELS = {};");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const moduleObject = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(require, moduleObject, moduleObject.exports);
  const { humanize } = moduleObject.exports;
  assert.equal(humanize('not_requested'), 'Not requested yet');
  assert.equal(humanize('data_first_copy'), 'First copy completed');
  assert.equal(humanize('some_new_state'), 'Some new state');
  assert.equal(humanize(null), '—');
});
