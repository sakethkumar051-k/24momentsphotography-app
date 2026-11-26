const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../app/api/fn/upsertWorkAssignment/route.ts'), 'utf8');
function loadTs(file, imports = {}) { const mod = { exports: {} }; new Function('require', 'module', 'exports', ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(name => imports[name] || require(name), mod, mod.exports); return mod.exports; }
function setup({ role = 'editor', active = true, extra = [] } = {}) {
  const records = new Map([...extra,
    ['users/crew', { name: 'Alex', role, isActive: active }],
    ['bookings/booking', { customerName: 'Couple', serviceType: 'Portrait', eventDate: { toDate: () => new Date('2026-11-01T12:00:00') }, assignedCrewUids: [] }],
  ]);
  let pushCount = 0;
  let raceOnRead = false;
  const ref = key => ({ key, id: key.split('/').at(-1), get: async () => { const before = records.get(key); if (raceOnRead && key.startsWith('workAssignments/')) { raceOnRead = false; records.set(key, { ...before, status: 'done', completedAt: 'completed-concurrently' }); } return { exists: records.has(key), data: () => before }; }, collection: name => collection(key + '/' + name), set: async data => records.set(key, data), update: async data => records.set(key, { ...records.get(key), ...data }) });
  const collection = key => ({ doc: id => ref(key + '/' + (id || `random-${Math.random()}`)) });
  let queue = Promise.resolve();
  const db = { collection, runTransaction(fn) { const op = queue.then(async () => {
    const writes = [];
    const tx = { get: async r => { if (raceOnRead && r.key.startsWith('workAssignments/')) { raceOnRead = false; records.set(r.key, { ...records.get(r.key), status: 'done', completedAt: 'completed-concurrently' }); } return { exists: records.has(r.key), data: () => records.get(r.key) }; }, create: (r, data) => writes.push(['create', r.key, data]), update: (r, data) => writes.push(['update', r.key, data]) };
    const result = await fn(tx);
    for (const [method, key] of writes) if (method === 'create' && records.has(key)) throw new Error('duplicate');
    for (const [method, key, data] of writes) records.set(key, method === 'update' ? { ...records.get(key), ...data } : data);
    return result;
  }); queue = op.catch(() => {}); return op; } };
  const imports = {
    zod: require('zod'),
    'node:crypto': require('node:crypto'),
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'now', arrayUnion: id => [id] }, Timestamp: { fromMillis: ms => ({ toDate: () => new Date(ms) }) } },
    '@/lib/firebase-admin': { adminDb: db },
    '@/lib/api-fn': { FnError: class FnError extends Error { constructor(message, status) { super(message); this.status = status; } }, defineFn: (fn, opts) => async body => { try { const parsed = opts.schema.parse(body); return { status: 200, data: await fn({ uid: 'owner' }, parsed) }; } catch (err) { return { status: err instanceof require('zod').ZodError ? 400 : err.status ?? 500, data: { error: err.message } }; } } },
    '@/lib/notifications': { sendPushNotification: async () => { pushCount++; } },
    '@/lib/labels': loadTs('../lib/labels.ts', { '@/types': loadTs('../types/index.ts') }),
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(name => imports[name] || require(name), mod, mod.exports);
  return { post: mod.exports.POST, records, pushes: () => pushCount, simulateConcurrentCompletion: () => { raceOnRead = true; } };
}
const payload = { parentType: 'booking', bookingId: 'booking', assigneeUid: 'crew', title: 'Edit photos', description: '', workDateMillis: Date.parse('2026-11-01T12:00:00'), requestId: 'same-save' };
test('repeat and concurrent create requests produce one assignment and one notification', async () => {
  const h = setup();
  const replies = await Promise.all([h.post(payload), h.post(payload), h.post(payload)]);
  assert.deepEqual(replies.map(r => r.status), [200, 200, 200]);
  assert.equal(new Set(replies.map(r => r.data.id)).size, 1);
  assert.equal([...h.records.keys()].filter(key => key.startsWith('workAssignments/')).length, 1);
  assert.equal(h.pushes(), 1);
});
test('inactive crew cannot be assigned', async () => {
  const h = setup({ active: false });
  assert.equal((await h.post(payload)).status, 409);
  assert.equal([...h.records.keys()].filter(key => key.startsWith('workAssignments/')).length, 0);
});
test('same request id with changed details is a conflict', async () => {
  const h = setup(); await h.post(payload);
  assert.equal((await h.post({ ...payload, title: 'Film editing' })).status, 409);
});
test('editing an assignment does not roll back a concurrent completion', async () => {
  const h = setup();
  const created = await h.post(payload);
  h.simulateConcurrentCompletion();
  const edited = await h.post({ ...payload, assignmentId: created.data.id, description: 'Use the selected takes' });
  assert.equal(edited.status, 200);
  assert.equal(h.records.get(`workAssignments/${created.data.id}`).status, 'done');
  assert.equal(h.records.get(`workAssignments/${created.data.id}`).completedAt, 'completed-concurrently');
});
test('assignment identifiers cannot contain Firestore path separators', async () => {
  const h = setup();
  assert.equal((await h.post({ ...payload, bookingId: 'other/path' })).status, 400);
  assert.equal((await h.post({ ...payload, assignmentId: 'other/path' })).status, 400);
});
test('assignment labels are readable when a wedding has no couple names or a booking lacks details', async () => {
  const h = setup({ extra: [
    ['weddings/w1', { customerName: 'Walk-in Wedding' }],
    ['weddings/w1/events/e1', { eventType: 'pre_wedding_shoot' }],
    ['bookings/bare', {}],
  ] });
  const wedding = await h.post({ ...payload, parentType: 'weddingEvent', bookingId: undefined, weddingId: 'w1', eventId: 'e1', requestId: 'wedding-label' });
  assert.equal(wedding.status, 200, JSON.stringify(wedding.data));
  const bare = await h.post({ ...payload, bookingId: 'bare', requestId: 'bare-label' });
  assert.equal(bare.status, 200, JSON.stringify(bare.data));
  const labels = [...h.records].filter(([k]) => k.startsWith('workAssignments/')).map(([, v]) => v.parentLabel);
  assert.ok(labels.includes('Walk-in Wedding · Pre wedding shoot'), labels.join(' | '));
  assert.ok(labels.includes('Booking'), labels.join(' | '));
  assert.ok(labels.every(l => !/undefined|·\s*$|·\s*·/.test(l)), labels.join(' | '));
});
