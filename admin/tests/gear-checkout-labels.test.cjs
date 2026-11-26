const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, imports) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function('require', 'module', 'exports', code)(name => imports[name] || require(name), mod, mod.exports);
  return mod.exports;
}

function fakeDb(rows) {
  const snap = key => ({ id: key.split('/').at(-1), exists: rows.has(key), data: () => rows.get(key) });
  const ref = key => ({ key, collection: name => collection(`${key}/${name}`) });
  const collection = key => {
    const query = { get: async () => ({ docs: [...rows.keys()].filter(k => k.startsWith(`${key}/`) && k.split('/').length === key.split('/').length + 1).map(snap) }), orderBy: () => query, limit: () => query };
    return { ...query, doc: id => ref(`${key}/${id}`) };
  };
  return { collection, getAll: async (...refs) => refs.map(r => snap(r.key)) };
}

test('gear checkout log names the job instead of showing raw document IDs', async () => {
  const rows = new Map([
    ['gearCheckouts/c1', { parentType: 'booking', bookingId: 'b1', parentId: 'b1', assetName: 'Lens' }],
    ['gearCheckouts/c2', { parentType: 'weddingEvent', weddingId: 'w1', weddingEventId: 'e1', assetName: 'Drone' }],
    ['gearCheckouts/c3', { parentType: 'booking', bookingId: 'gone', parentId: 'gone', assetName: 'Light' }],
    ['bookings/b1', { customerName: 'Diya', serviceType: 'cradle_shoot' }],
    ['weddings/w1', { brideName: 'Aisha', groomName: 'Rohan' }],
    ['weddings/w1/events/e1', { eventType: 'pre_wedding_shoot' }],
  ]);
  const db = fakeDb(rows);
  const serialize = load('lib/serialize-firestore.ts', {});
  const finance = load('lib/admin-finance-data.ts', { '@/lib/firebase-admin': { adminDb: db }, '@/lib/serialize-firestore': serialize });
  const list = load('lib/admin-list-data.ts', { 'firebase-admin/firestore': { FieldValue: {} }, '@/lib/firebase-admin': { adminDb: db }, '@/lib/serialize-firestore': serialize, '@/lib/admin-finance-data': finance });
  const { checkouts } = await list.loadGear();
  const byId = Object.fromEntries(checkouts.map(c => [c.id, c.parentName]));
  assert.equal(byId.c1, 'Diya · Cradle shoot');
  assert.equal(byId.c2, 'Aisha & Rohan · Pre wedding shoot');
  assert.equal(byId.c3, 'Booking');
});
