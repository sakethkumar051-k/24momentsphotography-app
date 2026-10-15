const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(relative, modules) {
  const file = path.join(__dirname, '..', relative);
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output)(name => name === '@/lib/transaction-notifications' ? load('lib/transaction-notifications.ts', modules) : modules[name] ?? require(name), module, module.exports);
  return module.exports;
}

test('PDF access uses the current profile role and rejects inactive accounts', async () => {
  let profile = { role: 'customer', isActive: true };
  const { authorizeDocumentViewer } = load('lib/document-auth.ts', {
    './api-fn': { verifyCaller: async () => ({ uid: 'customer', role: 'admin' }) },
    './firebase-admin': { adminDb: { collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => profile }) }) }) } },
  });
  assert.equal((await authorizeDocumentViewer()).role, 'customer');
  profile = { role: 'admin', isActive: false };
  assert.equal(await authorizeDocumentViewer(), null);
});

test('issuing a certificate persists it once and returns an authenticated download path', async () => {
  const records = new Map([
    ['users/crew', { role: 'photographer', name: 'Studio Photographer', isActive: true }],
    ['settings/studio', { name: 'Test studio' }],
  ]);
  const db = {
    collection: name => ({ doc: id => ({ path: `${name}/${id}`, id,
      get: async () => ({ exists: records.has(`${name}/${id}`), data: () => records.get(`${name}/${id}`) }),
      update: async fields => records.set(`${name}/${id}`, { ...records.get(`${name}/${id}`), ...fields }),
    }), where: (field, _op, value) => ({ collection: name, field, value }) }),
    runTransaction: async callback => callback({
      get: async ref => ref.collection ? { docs: [...records].filter(([key, data]) => key.startsWith(ref.collection + '/') && data[ref.field] === ref.value).map(([key, data]) => ({ id: key.split('/').at(-1), data: () => data })) } : ({ exists: records.has(ref.path), data: () => records.get(ref.path) }),
      create: (ref, data) => records.set(ref.path, data),
    }),
  };
  class FnError extends Error {}
  const { POST } = load('app/api/fn/generateCertificate/route.ts', {
    '@/lib/firebase-admin': { adminDb: db },
    './firebase-admin': { adminDb: db },
    '@/lib/api-fn': { FnError, defineFn: (handler, { schema }) => (ctx, input) => handler(ctx, schema.parse(input)) },
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'now' } },
  });
  const input = { photographerId: 'crew', issuedOn: '2026-10-15' };
  const first = await POST({ uid: 'owner' }, input);
  const retry = await POST({ uid: 'owner' }, input);
  assert.equal(first.certificateId, retry.certificateId);
  assert.match(first.documentPath, /^\/api\/documents\/certificates\?certificateId=/);
  assert.equal([...records.keys()].filter(key => key.startsWith('certificates/')).length, 1);
  assert.equal([...records.keys()].filter(key => key.startsWith('notifications/')).length, 1);
  assert.throws(() => POST({ uid: 'owner' }, { ...input, issuedOn: '2026-02-31' }));
  records.set('users/crew', { role: 'customer', isActive: true });
  await assert.rejects(POST({ uid: 'owner' }, { ...input, issuedOn: '2026-10-16' }));
});

test('certificate download rejects another crew member and serves the owner a private PDF', async () => {
  let viewer = { uid: 'other', role: 'photographer' };
  class Response {
    constructor(body, init) { this.body = body; this.headers = init.headers; this.status = 200; }
    static json(body, init) { return { body, status: init.status }; }
  }
  const { GET } = load('app/api/documents/certificates/route.ts', {
    'next/server': { NextResponse: Response },
    '@/lib/document-auth': { authorizeDocumentViewer: async () => viewer },
    '@/lib/firebase-admin': { adminDb: { collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => ({ photographerId: 'crew', photographerName: 'Studio Photographer', issuedOn: '2026-10-15' }) }) }) }) } },
    '@/lib/certificate-pdf': { buildCertificatePdf: async () => Buffer.from('%PDF-fixture') },
  });
  const request = { nextUrl: new URL('https://studio.example/api/documents/certificates?certificateId=certificate') };
  assert.equal((await GET(request)).status, 403);
  viewer = { uid: 'crew', role: 'photographer' };
  const response = await GET(request);
  assert.equal(response.status, 200);
  assert.equal(response.headers['Content-Type'], 'application/pdf');
  assert.equal(response.headers['Cache-Control'], 'private, no-store');
  viewer = null;
  assert.equal((await GET(request)).status, 401);
});
