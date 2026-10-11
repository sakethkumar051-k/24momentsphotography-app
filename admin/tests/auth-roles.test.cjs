const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
function load(file, profile, claim = 'admin') {
  const modules = {
    'next/headers': { headers: () => new Map(), cookies: () => ({ get: () => ({ value: 'session' }) }) },
    'next/server': { NextResponse: { json: (data, options) => ({ data, status: options?.status || 200 }) } },
    './firebase-admin': {
      adminAuth: { verifySessionCookie: async () => ({ uid: 'owner', role: claim }) },
      adminDb: {
        collection: () => ({
          doc: () => ({
            get: async () => ({ exists: !!profile, data: () => profile }),
          }),
        }),
      },
    },
  };
  const output = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output)(name => modules[name] || require(name), module, module.exports);
  return module.exports;
}
for (const profile of [{ role: 'admin', isActive: false }, { role: 'customer', isActive: true }]) {
  test(`owner session respects current profile ${JSON.stringify(profile)}`, async () => {
    assert.equal(await load('auth.ts', profile).verifyAdmin(), null);
  });
  test(`API requires current role and active state ${JSON.stringify(profile)}`, async () => {
    const api = load('api-fn.ts', profile);
    const route = api.defineFn(async () => ({ saved: true }), { requireRole: 'admin' });
    assert.equal((await route({ json: async () => ({}) })).status, 403);
  });
}
test('owner without custom claim can use current admin profile', async () => {
  assert.equal((await load('auth.ts', { role: 'admin', isActive: true }, null).verifyAdmin()).uid, 'owner');
});
test('legacy owner profile without an active flag stays usable', async () => {
  assert.equal((await load('auth.ts', { role: 'admin' }, null).verifyAdmin()).uid, 'owner');
  const api = load('api-fn.ts', { role: 'admin' }, null);
  const route = api.defineFn(async () => ({ saved: true }), { requireRole: 'admin' });
  assert.equal((await route({ json: async () => ({}) })).status, 200);
});
test('claim-only legacy owner remains supported when no profile exists', async () => {
  assert.equal((await load('auth.ts', undefined).verifyAdmin()).uid, 'owner');
});
test('API resolves current profile role even when handler has no role requirement', async () => {
  const api = load('api-fn.ts', { role: 'editor', isActive: true });
  const route = api.defineFn(async ctx => ({ role: ctx.role }));
  assert.equal((await route({ json: async () => ({}) })).data.role, 'editor');
});
