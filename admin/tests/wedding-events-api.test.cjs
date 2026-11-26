const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const originSource = fs.readFileSync(path.join(__dirname, '../lib/request-origin.ts'), 'utf8');
const originModule = { exports: {} };
new Function('module', 'exports', ts.transpileModule(originSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(originModule, originModule.exports);
const payload = { weddingId: 'w1', eventId: 'function1', create: true, eventType: 'haldi', date: '2026-10-20', startTime: '10:00', endTime: '13:00', location: 'Studio', notes: '' };
function setup({ admin = true } = {}) {
  const records = new Map([['weddings/w1', { brideName: 'Bride', groomName: 'Groom', customerName: 'Saved customer', customerPhone: '9876543210' }]]);
  const snapshot = ref => ({ exists: records.has(ref.key), data: () => records.get(ref.key) });
  const collection = key => ({ doc: id => reference(key + '/' + id), orderBy() { return this; }, get: async () => ({ docs: [...records].filter(([name]) => name.startsWith(key + '/') && name.split('/').length === key.split('/').length + 1).map(([name, data]) => ({ id: name.split('/').at(-1), data: () => data })) }) });
  const reference = key => ({ key, id: key.split('/').at(-1), get: async () => snapshot({ key }), delete: async () => records.delete(key), collection: name => collection(key + '/' + name) });
  const db = { collection, runTransaction: async callback => callback({ get: async ref => snapshot(ref), create: (ref, data) => records.set(ref.key, data), update: (ref, data) => records.set(ref.key, { ...records.get(ref.key), ...data }) }) };
  const imports = {
    'next/server': { NextResponse: { json: (data, options = {}) => ({ data, status: options.status || 200 }) } },
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'server-time' }, Timestamp: { fromDate: value => value } },
    '@/lib/auth': { verifyAdmin: async () => admin ? { uid: 'owner' } : null }, '@/lib/firebase-admin': { adminDb: db },
    '@/lib/request-origin': originModule.exports,
  };
  const output = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../app/api/admin/wedding-events/route.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', output)(name => imports[name] || require(name), mod, mod.exports);
  const request = (data = payload, origin = 'https://studio.test') => ({ headers: new Headers({ origin }), nextUrl: new URL('https://studio.test/api/admin/wedding-events?weddingId=w1'), json: async () => data });
  return { route: mod.exports, records, request };
}
test('function saves and reads require a verified admin session', async () => {
  const h = setup({ admin: false });
  assert.equal((await h.route.POST(h.request())).status, 401);
  assert.equal((await h.route.GET(h.request())).status, 401);
  assert.equal(h.records.size, 1);
});
test('cross-origin and malformed function saves do not write', async () => {
  const h = setup();
  assert.equal((await h.route.POST(h.request(payload, 'https://other.test'))).status, 403);
  for (const patch of [{ date: '2026-02-30' }, { startTime: '26:00' }, { location: '' }, { weddingId: '../other' }, { quotedPrice: 100 }]) assert.equal((await h.route.POST(h.request({ ...payload, ...patch }))).status, 400);
  assert.equal(h.records.size, 1);
});
test('owner session alone creates a function and retry retains one record', async () => {
  const h = setup();
  assert.equal((await h.route.POST(h.request())).status, 200);
  assert.equal((await h.route.POST(h.request())).status, 200);
  assert.equal(h.records.size, 2);
  const event = h.records.get('weddings/w1/events/function1');
  assert.equal(event.customerName, 'Saved customer');
  assert.equal(event.status, 'scheduled');
  assert.equal(event.quotedPrice, null);
  assert.equal(event.eventDate.toISOString(), '2026-10-20T06:30:00.000Z');
  assert.deepEqual(event.brideSide.photographerIds, []);
});
test('function edits preserve assigned team, price, and delivery state', async () => {
  const h = setup();
  h.records.set('weddings/w1/events/function1', { quotedPrice: 12300, brideSide: { photographerIds: ['crew1'] }, photosDelivered: true });
  assert.equal((await h.route.POST(h.request({ ...payload, create: false, location: 'New venue' }))).status, 200);
  const event = h.records.get('weddings/w1/events/function1');
  assert.equal(event.location, 'New venue');
  assert.equal(event.quotedPrice, 12300);
  assert.equal(event.photosDelivered, true);
  assert.deepEqual(event.brideSide.photographerIds, ['crew1']);
});
test('missing weddings and edits to missing functions are rejected', async () => {
  const h = setup();
  assert.equal((await h.route.POST(h.request({ ...payload, weddingId: 'missing' }))).status, 404);
  assert.equal((await h.route.POST(h.request({ ...payload, create: false }))).status, 404);
  assert.equal(h.records.size, 1);
});
test('functions load through the owner session without browser Firebase authentication', async () => {
  const h = setup();
  await h.route.POST(h.request());
  const result = await h.route.GET(h.request());
  assert.equal(result.status, 200);
  assert.equal(result.data.events[0].id, 'function1');
});

test('function deletion requires an admin, same origin, and valid IDs', async () => {
  const unauth = setup({ admin: false });
  assert.equal((await unauth.route.DELETE(unauth.request())).status, 401);
  const h = setup();
  assert.equal((await h.route.DELETE(h.request(payload, 'https://other.test'))).status, 403);
  assert.equal((await h.route.DELETE(h.request())).status, 400);
  await h.route.POST(h.request());
  const request = h.request(); request.nextUrl.searchParams.set('eventId', payload.eventId);
  assert.equal((await h.route.DELETE(request)).status, 200);
  assert.equal(h.records.size, 1);
});
test('quantities and both-side coverage survive create/read/edit; old clients preserve them', async () => {
 const h=setup(); const details={...payload,eventType:'formalities',serviceRequirements:{photography:2,cinematic:1},coverageSide:'both'};
 assert.equal((await h.route.POST(h.request(details))).status,200);
 assert.deepEqual((await h.route.GET(h.request())).data.events[0].serviceRequirements,details.serviceRequirements);
 await h.route.POST(h.request({...payload,create:false}));
 assert.equal(h.records.get('weddings/w1/events/function1').coverageSide,'both');
 assert.deepEqual(h.records.get('weddings/w1/events/function1').serviceRequirements,details.serviceRequirements);
});
test('invalid quantities and side never write',async()=>{const h=setup(); for(const patch of [{serviceRequirements:{photography:-1}},{serviceRequirements:{drone:1.5}},{serviceRequirements:{album:100}},{serviceRequirements:{fake:1}},{coverageSide:'all'}]) assert.equal((await h.route.POST(h.request({...payload,...patch}))).status,400);assert.equal(h.records.size,1);});

test('new Other functions need a name and older edits preserve saved custom labels', async () => {
 const h=setup();
 assert.equal((await h.route.POST(h.request({...payload,eventType:'other'}))).status,400);
 assert.equal((await h.route.POST(h.request({...payload,eventType:'other',customLabel:'Special ceremony'}))).status,200);
 await h.route.POST(h.request({...payload,eventType:'other',create:false}));
 assert.equal(h.records.get('weddings/w1/events/function1').customLabel,'Special ceremony');
 assert.equal((await h.route.POST(h.request({...payload,eventType:'other',create:false,customLabel:''}))).status,400);
 assert.equal(h.records.get('weddings/w1/events/function1').customLabel,'Special ceremony');
 // Changing a special function to a named type must not keep showing the old custom name.
 assert.equal((await h.route.POST(h.request({...payload,eventType:'sangeet',create:false,customLabel:'Special ceremony'}))).status,200);
 assert.equal(h.records.get('weddings/w1/events/function1').customLabel,null);
});
