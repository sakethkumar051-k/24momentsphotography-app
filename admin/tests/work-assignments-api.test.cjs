const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../app/api/admin/work-assignments/route.ts'), 'utf8');
const originSource = fs.readFileSync(path.join(__dirname, '../lib/request-origin.ts'), 'utf8');
const originModule = { exports: {} };
new Function('module', 'exports', ts.transpileModule(originSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(originModule, originModule.exports);
function harness(admin = true) {
  const records = new Map([
    ['workAssignments/task-1', { parentId: 'w1__e1', parentType: 'weddingEvent', weddingId: 'w1', weddingEventId: 'e1', assigneeUid: 'crew1', title: 'Edit film' }],
    ['workAssignments/task-2', { parentId: 'w2__e2', parentType: 'weddingEvent', weddingId: 'w2', weddingEventId: 'e2', assigneeUid: 'crew2', title: 'Other couple' }],
  ]);
  const collection = name => ({
    where(field, op, value) { return { get: async () => ({ docs: [...records].filter(([key, data]) => key.startsWith(name + '/') && data[field] === value).map(([key, data]) => ({ id: key.split('/')[1], data: () => data })) }) }; },
    doc(id) { return { get: async () => ({ exists: records.has(`${name}/${id}`), data: () => records.get(`${name}/${id}`) }), delete: async () => records.delete(`${name}/${id}`) }; },
  });
  const imports = {
    'next/server': { NextResponse: { json: (data, opts) => ({ data, status: opts?.status ?? 200 }) } },
    '@/lib/auth': { verifyAdmin: async () => admin ? { uid: 'owner' } : null },
    '@/lib/firebase-admin': { adminDb: { collection } },
    '@/lib/serialize-firestore': { serializeFirestoreData: x => x },
    '@/lib/request-origin': originModule.exports,
    zod: require('zod'),
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(name => imports[name] || require(name), mod, mod.exports);
  const request = (url, body) => ({ nextUrl: new URL(url), headers: new Headers({ origin: 'https://studio.test' }), json: async () => body });
  return { route: mod.exports, request, records };
}
test('assignment list requires owner session', async () => {
  const h = harness(false);
  assert.equal((await h.route.GET(h.request('https://studio.test/api/admin/work-assignments?parentType=weddingEvent&weddingId=w1&eventId=e1'))).status, 401);
});
test('assignment list contains only requested event', async () => {
  const h = harness();
  h.records.set('workAssignments/booking-collision', { parentId: 'w1__e1', parentType: 'booking', assigneeUid: 'crew3', title: 'Another job' });
  const res = await h.route.GET(h.request('https://studio.test/api/admin/work-assignments?parentType=weddingEvent&weddingId=w1&eventId=e1'));
  assert.deepEqual(res.data.assignments.map(a => a.id), ['task-1']);
});
test('assignment delete rejects cross-origin and missing id', async () => {
  const h = harness();
  const bad = h.request('https://studio.test/api/admin/work-assignments', { assignmentId: 'task-1' }); bad.headers = new Headers({ origin: 'https://other.test' });
  assert.equal((await h.route.DELETE(bad)).status, 403);
  assert.equal((await h.route.DELETE(h.request('https://studio.test/api/admin/work-assignments', {}))).status, 400);
  assert.equal(h.records.size, 2);
});
