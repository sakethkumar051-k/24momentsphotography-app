const { test } = require('node:test');
const assert = require('node:assert/strict');
const { serverFlow } = require('./helpers/server-flow.cjs');

const emptySide = { teamLeadId: null, photographerIds: [], videographerIds: [] };
const seed = side => ({
  'users/admin': { role: 'admin', isActive: true },
  'weddings/w1': { status: 'active', customerId: 'customer' },
  'weddings/w1/events/e1': { eventType: 'pre_wedding_shoot', status: 'scheduled', brideSide: side, groomSide: emptySide },
});

test('"Crew dispatched" does not mark a function with no crew as team assigned', async () => {
  const h = serverFlow(seed(emptySide));
  await h.handler('setProgressStage')({ target: 'weddingEvent', weddingId: 'w1', eventId: 'e1', stage: 'crew_dispatched' });
  const event = h.records.get('weddings/w1/events/e1');
  assert.equal(event.progress.stage, 'crew_dispatched');
  assert.equal(event.status, 'scheduled');
  // The couple's notification names the function in words, not the stored key.
  assert.ok(h.notices.some(([, title]) => title === 'Pre Wedding Shoot'));
});

test('"Crew dispatched" still marks a staffed function as team assigned', async () => {
  const h = serverFlow(seed({ ...emptySide, photographerIds: ['p1'] }));
  await h.handler('setProgressStage')({ target: 'weddingEvent', weddingId: 'w1', eventId: 'e1', stage: 'crew_dispatched' });
  assert.equal(h.records.get('weddings/w1/events/e1').status, 'team_assigned');
});
