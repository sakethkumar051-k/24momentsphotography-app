const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(relative, dependencies = {}) {
  const mod = { exports: {} };
  const file = path.resolve(__dirname, '..', relative);
  if (!fs.existsSync(file)) return {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function('require', 'module', 'exports', code)(name => dependencies[name] || require(name), mod, mod.exports);
  return mod.exports;
}
const catalogue = load('lib/shoot-catalogue.ts');
const library = () => load('lib/wedding-inquiry.ts', { '@/lib/shoot-catalogue': catalogue });
const payload = { requestId: 'stable-request', brideName: 'Bride', groomName: 'Groom', brideSideContact: null, groomSideContact: null, weddingDateMillis: Date.UTC(2027, 0, 15), primaryLocation: 'Test venue', deliverables: { cameras: 0, photos: true, videos: false, album: false, droneShots: false, cinematicFilm: false }, notes: '', events: [{ eventType: 'wedding', customLabel: null, serviceRequirements: { photography: 2 }, coverageSide: 'both', eventDateMillis: Date.UTC(2027, 0, 15), startTime: '10:00', endTime: '13:00', location: 'Test venue' }] };
test('supports all 15 function types with eight quantities without a client rule expression limit', () => {
  const { weddingInquirySchema } = library();
  assert.ok(weddingInquirySchema);
  const input = { ...payload, events: Object.keys(catalogue.EVENT_LABELS).map(eventType => ({ ...payload.events[0], eventType, customLabel: eventType === 'other' ? 'Family gathering' : null, serviceRequirements: { photography: 1, videography: 2, cinematic: 1, candid: 1, drone: 1, led: 1, live: 1, album: 1 } })) };
  assert.equal(weddingInquirySchema.parse(input).events.length, 15);
});
test('inquiry validation rejects invented finance, invalid quantities, unknown functions and half-entered times', () => {
  const { weddingInquirySchema } = library();
  assert.ok(weddingInquirySchema);
  for (const change of [{ quotation: { status: 'accepted' } }, { events: [] }, { events: [{ ...payload.events[0], serviceRequirements: { photography: -1 } }] }, { events: [{ ...payload.events[0], eventType: 'invalid' }] }, { events: [{ ...payload.events[0], endTime: '' }] }]) {
    assert.equal(weddingInquirySchema.safeParse({ ...payload, ...change }).success, false);
  }
});
test('inquiry requires one main wedding, unique function types and valid optional side contacts', () => {
  const { weddingInquirySchema } = library();
  for (const change of [{ events: [{ ...payload.events[0], eventType: 'haldi' }] }, { events: [payload.events[0], payload.events[0]] }, { brideSideContact: 'wrong' }]) assert.equal(weddingInquirySchema.safeParse({ ...payload, ...change }).success, false);
  assert.equal(weddingInquirySchema.safeParse({ ...payload, brideSideContact: '+91 98765 43210' }).success, true);
});

test('server creates one inquiry on retry, derives customer identity and rejects changed requests', async () => {
  const records = new Map([['users/customer', { name: 'Verified Customer', phone: '9876543210' }]]);
  let seq = 0, queue = Promise.resolve(), options;
  const ref = key => ({ path: key, id: key.split('/').at(-1), collection: name => ({ doc: id => ref(`${key}/${name}/${id}`) }) });
  const db = { collection: name => ({ doc: id => ref(`${name}/${id || `new-${++seq}`}`) }), runTransaction: callback => {
    const work = queue.then(async () => {
      const writes = [];
      const result = await callback({ get: async r => ({ exists: records.has(r.path), data: () => records.get(r.path) }), create: (r, value) => writes.push([r.path, value]) });
      for (const [key] of writes) if (records.has(key)) throw new Error('Duplicate record');
      for (const [key, value] of writes) records.set(key, value);
      return result;
    }); queue = work.catch(() => {}); return work;
  } };
  class FnError extends Error { constructor(message, status) { super(message); this.status = status; } }
  const route = load('app/api/fn/submitWeddingInquiry/route.ts', {
    '@/lib/wedding-inquiry': library(), '@/lib/firebase-admin': { adminDb: db },
    '@/lib/api-fn': { FnError, defineFn: (handler, config) => { options = config; return input => handler({ uid: 'customer' }, config.schema.parse(input)); } },
    'firebase-admin/firestore': { Timestamp: { fromMillis: value => ({ millis: value }) }, FieldValue: { serverTimestamp: () => 'server-time' } },
  });
  assert.equal(typeof route.POST, 'function');
  const [one, two] = await Promise.all([route.POST(payload), route.POST(payload)]);
  assert.equal(options.requireRole, 'customer');
  assert.equal(one.weddingId, two.weddingId);
  const saved = records.get(`weddings/${one.weddingId}`);
  assert.equal(saved.customerId, 'customer');
  assert.equal(saved.customerName, 'Verified Customer');
  assert.equal(saved.status, 'inquiry');
  assert.equal(saved.quotation.totalAmount, null);
  assert.equal(saved.advance.status, 'not_requested');
  const events = [...records.entries()].filter(([key]) => key.startsWith(`weddings/${one.weddingId}/events/`));
  assert.equal(events.length, 1);
  assert.deepEqual(events[0][1].serviceRequirements, { photography: 2 });
  assert.equal(events[0][1].brideSide.teamLeadId, null);
  assert.equal(events[0][1].quotedPrice, null);
  await assert.rejects(route.POST({ ...payload, primaryLocation: 'Changed venue' }), /already used/i);
});
