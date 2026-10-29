const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const emptySide = () => ({ teamLeadId: null, teamLeadName: null, photographerIds: [], photographerNames: [], videographerIds: [], videographerNames: [] });

function setup() {
  const records = new Map([
    ['users/lead', { name: 'Active Lead', role: 'team_lead', isActive: true }],
    ['users/photo', { name: 'Active Photographer', role: 'photographer', isActive: true }],
    ['users/inactive', { name: 'Inactive Lead', role: 'team_lead', isActive: false }],
    ['users/editor', { name: 'Editor', role: 'editor', isActive: true }],
    ['weddings/wedding', { brideName: 'Bride', groomName: 'Groom' }],
    ['weddings/wedding/events/event', { eventType: 'wedding', status: 'scheduled', brideSide: emptySide(), groomSide: emptySide() }],
  ]);
  const reference = key => ({
    key,
    id: key.split('/').at(-1),
    collection: name => collection(key + '/' + name),
    get: async () => ({ id: key.split('/').at(-1), exists: records.has(key), data: () => records.get(key) }),
    update: async patch => {
      const next = structuredClone(records.get(key));
      for (const [field, value] of Object.entries(patch)) {
        const bits = field.split('.');
        let cursor = next;
        for (const bit of bits.slice(0, -1)) cursor = cursor[bit] ??= {};
        cursor[bits.at(-1)] = value;
      }
      records.set(key, next);
    },
  });
  const collection = key => ({ doc: id => reference(key + '/' + id) });
  const imports = {
    zod: require('zod'),
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'now' } },
    '@/lib/firebase-admin': { adminDb: { collection } },
    '@/lib/api-fn': {
      FnError: class FnError extends Error { constructor(message, status) { super(message); this.status = status; } },
      defineFn: (fn, options) => async body => {
        try { return { status: 200, data: await fn({ uid: 'owner' }, options.schema.parse(body)) }; }
        catch (error) { return { status: error instanceof require('zod').ZodError ? 400 : error.status ?? 500, data: { error: error.message } }; }
      },
    },
    '@/lib/notifications': { sendPushNotification: async () => {} },
  };
  const source = fs.readFileSync(path.join(__dirname, '../app/api/fn/assignTeam/route.ts'), 'utf8');
  const module = { exports: {} };
  new Function('require', 'module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(name => imports[name] || require(name), module, module.exports);
  return { post: module.exports.POST, records, event: () => records.get('weddings/wedding/events/event') };
}

const assignment = { weddingId: 'wedding', eventId: 'event', side: 'bride', teamLeadId: 'lead', photographerIds: ['photo'], videographerIds: [] };

test('active crew is assigned to the correct wedding side', async () => {
  const h = setup();
  assert.equal((await h.post(assignment)).status, 200);
  assert.equal(h.event().status, 'team_assigned');
  assert.equal(h.event().brideSide.teamLeadName, 'Active Lead');
  assert.deepEqual(h.event().brideSide.photographerNames, ['Active Photographer']);
});

test('a photographer can be assigned without a team lead', async () => {
  const h = setup();
  assert.equal((await h.post({ ...assignment, teamLeadId: null })).status, 200);
  assert.equal(h.event().brideSide.teamLeadId, null);
  assert.deepEqual(h.event().brideSide.photographerIds, ['photo']);
});

test('inactive or wrong-role crew cannot be assigned', async () => {
  for (const invalid of [{ teamLeadId: 'inactive' }, { photographerIds: ['editor'] }, { teamLeadId: 'missing' }]) {
    const h = setup();
    assert.equal((await h.post({ ...assignment, ...invalid })).status, 409);
    assert.equal(h.event().status, 'scheduled');
    assert.equal(h.event().brideSide.teamLeadId, null);
  }
});

test('clearing the last side returns the event to scheduled', async () => {
  const h = setup();
  await h.post(assignment);
  assert.equal((await h.post({ ...assignment, teamLeadId: null, photographerIds: [] })).status, 200);
  assert.equal(h.event().status, 'scheduled');
});

test('clearing one side keeps team status when the other side still has crew', async () => {
  const h = setup();
  await h.post({ ...assignment, side: 'groom' });
  await h.post(assignment);
  assert.equal((await h.post({ ...assignment, teamLeadId: null, photographerIds: [] })).status, 200);
  assert.equal(h.event().status, 'team_assigned');
});

test('a promoted lead retains photographer capability while inactive people remain unavailable', async () => {
  const h = setup();
  h.records.get('users/lead').capabilities = ['photographer'];
  assert.equal((await h.post({ ...assignment, photographerIds: ['lead'] })).status, 200);
  assert.deepEqual(h.event().brideSide.photographerNames, ['Active Lead']);
  h.records.get('users/lead').isActive = false;
  assert.equal((await h.post({ ...assignment, teamLeadId: null, photographerIds: ['lead'] })).status, 409);
});
