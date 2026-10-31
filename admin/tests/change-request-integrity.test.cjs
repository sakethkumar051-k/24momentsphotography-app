const { test } = require('node:test');
const assert = require('node:assert/strict');
const { serverFlow } = require('./helpers/server-flow.cjs');
const parent = { status: 'confirmed', customerId: 'customer', customerName: 'Customer', eventDate: '2026-11-10' };
const request = { parentType: 'booking', parentId: 'p1', customerId: 'customer', kind: 'cancel', reason: 'A schedule conflict', status: 'open' };
const createInput = { parentType: 'booking', parentId: 'p1', kind: 'cancel', reason: 'A schedule conflict' };

test('two simultaneous customer requests create only one open studio action', async () => {
  const h = serverFlow({ 'bookings/p1': parent });
  const create = h.handler('createChangeRequest');
  const results = await Promise.allSettled([create(createInput, 'customer'), create(createInput, 'customer')]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal([...h.records.keys()].filter(key => key.startsWith('changeRequests/')).length, 1);
});
test('an unrelated wedding request with the same ID does not block a booking request', async () => {
  const h = serverFlow({ 'bookings/p1': parent, 'changeRequests/wedding': { ...request, parentType: 'wedding' } });
  await h.handler('createChangeRequest')(createInput, 'customer');
  assert.equal([...h.records.keys()].filter(key => key.startsWith('changeRequests/')).length, 2);
});
test('approving a request cannot overwrite another operator already declining it', async () => {
  const h = serverFlow({ 'bookings/p1': parent, 'changeRequests/r1': request });
  const resolve = h.handler('resolveChangeRequest');
  const pause = h.pause('changeRequests/r1');
  const approving = resolve({ requestId: 'r1', outcome: 'approved' });
  await pause.started;
  await resolve({ requestId: 'r1', outcome: 'declined' });
  pause.release();
  await assert.rejects(approving, /already handled/i);
  assert.equal(h.records.get('bookings/p1').status, 'confirmed');
  assert.equal(h.records.get('changeRequests/r1').status, 'declined');
});
test('a failed cancellation commit leaves both the job and customer request unchanged', async () => {
  const h = serverFlow({ 'bookings/p1': parent, 'changeRequests/r1': request }, { failCommit: true });
  await assert.rejects(h.handler('resolveChangeRequest')({ requestId: 'r1', outcome: 'approved' }), /Injected commit failure/);
  assert.equal(h.records.get('bookings/p1').status, 'confirmed');
  assert.equal(h.records.get('changeRequests/r1').status, 'open');
});
