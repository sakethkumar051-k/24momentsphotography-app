const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { serverFlow } = require('./helpers/server-flow.cjs');

function setup(options = {}) {
  const h = serverFlow({
    'users/admin': { role: 'admin', name: 'Owner', isActive: true },
    'gearAssets/a1': { name: 'Camera', kind: 'camera', status: 'in_studio' },
    'bookings/b1': { customerId: 'customer', status: 'confirmed' },
    'weddings/w1': { customerId: 'customer', status: 'active' },
    'weddings/w1/events/e1': { status: 'scheduled' },
    ...(options.seed ?? {}),
  }, { failCommit: options.failCommit, imports: {
    'next/server': { NextResponse: { json: (data, opts = {}) => ({ status: opts.status ?? 200, data }) } },
    '@/lib/auth': { verifyAdmin: async () => options.admin === false ? null : { uid: 'admin' } },
    '@/lib/request-origin': { isSameRequestOrigin: request => request.headers.get('origin') !== 'https://foreign.test' },
    '@/lib/admin-list-data': { loadGear: async () => ({ assets: [], checkouts: [] }) },
  } });
  const route = h.module(path.resolve(__dirname, '../app/api/admin/gear/route.ts'));
  return { ...h, post: (input, origin = 'https://studio.test') => route.POST({ json: async () => input, headers: new Headers({ origin }) }) };
}
const checkout = changes => ({ action: 'checkout', requestId: 'request-checkout-1', assetId: 'a1', parentType: 'booking', bookingId: 'b1', ...changes });

test('equipment mutation requires admin and rejects foreign-origin cookie requests', async () => {
  assert.equal((await setup({ admin: false }).post(checkout())).status, 401);
  assert.equal((await setup().post(checkout(), 'https://foreign.test')).status, 403);
});
test('simultaneous checkouts issue one asset once and retries reuse the saved checkout', async () => {
  const h = setup();
  const results = await Promise.all([h.post(checkout()), h.post(checkout({ requestId: 'request-checkout-2' }))]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const saved = results.find(r => r.status === 200).data;
  const winner = results[0].status === 200 ? 'request-checkout-1' : 'request-checkout-2';
  const retry = await h.post(checkout({ requestId: winner }));
  assert.equal(retry.data.checkoutId, saved.checkoutId);
  assert.equal(retry.data.alreadyApplied, true);
  assert.equal([...h.records.keys()].filter(key => key.startsWith('gearCheckouts/')).length, 1);
  assert.equal(h.records.get('gearAssets/a1').status, 'checked_out');
});
test('a failed checkout leaves neither an issued asset nor an orphan ledger', async () => {
  const h = setup({ failCommit: true });
  assert.equal((await h.post(checkout())).status, 500);
  assert.equal(h.records.get('gearAssets/a1').status, 'in_studio');
  assert.equal([...h.records.keys()].filter(key => key.startsWith('gearCheckouts/')).length, 0);
});
test('maintenance, legacy open checkout and absent wedding functions cannot be checked out', async () => {
  for (const seed of [
    { 'gearAssets/a1': { name: 'Camera', kind: 'camera', status: 'maintenance' } },
    { 'gearCheckouts/legacy': { assetId: 'a1', status: 'out' } },
  ]) assert.equal((await setup({ seed }).post(checkout())).status, 409);
  assert.equal((await setup().post(checkout({ parentType: 'weddingEvent', bookingId: undefined, weddingId: 'w1', eventId: 'absent' }))).status, 404);
});
test('missing gear stays unavailable until a later successful recovery return', async () => {
  const h = setup();
  const out = await h.post(checkout());
  const missing = await h.post({ action: 'return', requestId: 'request-missing-1', checkoutId: out.data.checkoutId, status: 'missing', conditionIn: 'Not located' });
  assert.equal(missing.status, 200);
  assert.equal(h.records.get('gearAssets/a1').status, 'checked_out');
  assert.equal((await h.post(checkout({ requestId: 'request-checkout-2' }))).status, 409);
  assert.equal((await h.post({ action: 'return', requestId: 'request-return-1', checkoutId: out.data.checkoutId, status: 'returned' })).status, 200);
  assert.equal(h.records.get('gearAssets/a1').status, 'in_studio');
});
test('returning an old checkout cannot release equipment already issued on a newer checkout', async () => {
  const h = setup();
  const out = await h.post(checkout());
  await h.post({ action: 'return', requestId: 'request-return-1', checkoutId: out.data.checkoutId, status: 'returned' });
  const next = await h.post(checkout({ requestId: 'request-checkout-2' }));
  const replay = await h.post({ action: 'return', requestId: 'request-return-2', checkoutId: out.data.checkoutId, status: 'returned' });
  assert.equal(replay.status, 200);
  assert.equal(h.records.get('gearAssets/a1').status, 'checked_out');
  assert.equal(h.records.get('gearAssets/a1').activeCheckoutId, next.data.checkoutId);
});
test('asset creation is idempotent, validates safe identifiers and rejects altered request reuse', async () => {
  const h = setup();
  const input = { action: 'createAsset', requestId: 'request-create-1', name: 'Backup camera', kind: 'camera' };
  const first = await h.post(input);
  assert.equal(first.status, 200);
  assert.equal((await h.post(input)).data.assetId, first.data.assetId);
  assert.equal((await h.post({ ...input, name: 'Different camera' })).status, 409);
  assert.equal((await h.post({ ...input, requestId: 'bad/key' })).status, 400);
  assert.equal(h.records.get(`gearAssets/${first.data.assetId}`).createdByAdminId, 'admin');
});
