const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function fixture({ age = 0, verificationError, pending = false } = {}) {
  const deleted = [];
  class FnError extends Error {}
  const modules = {
    'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status || 200 }) } },
    '@/lib/request-origin': { isSameRequestOrigin: () => true },
    '@/lib/api-fn': { FnError },
    '@/lib/account-deletion': { deleteCustomerAccount: async uid => deleted.push(uid) },
    '@/lib/firebase-admin': {
      adminAuth: { verifyIdToken: async (_token, revoked) => {
        if (revoked && verificationError) throw { code: verificationError };
        return { uid: 'self', auth_time: Date.now() / 1000 - age };
      } },
      adminDb: { collection: () => ({ doc: () => ({ get: async () => ({ exists: pending, data: () => ({ requestedByUid: 'self' }) }) }) }) },
    },
  };
  const source = fs.readFileSync(path.join(__dirname, '../app/api/account/delete/route.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: 1, target: 7 } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(name => modules[name] || require(name), module, module.exports);
  const request = { headers: new Map([['authorization', 'Bearer token']]), json: async () => ({ confirmation: 'DELETE', uid: 'another-user' }) };
  return { POST: module.exports.POST, request, deleted };
}

test('a fresh customer can delete only their own account', async () => {
  const state = fixture();
  assert.equal((await state.POST(state.request)).status, 200);
  assert.deepEqual(state.deleted, ['self']);
});
test('stale sign-in is rejected before any deletion side effect', async () => {
  const state = fixture({ age: 3600 });
  assert.equal((await state.POST(state.request)).status, 401);
  assert.deepEqual(state.deleted, []);
});
test('a revoked or disabled token cannot start or resume deletion', async () => {
  for (const verificationError of ['auth/id-token-revoked', 'auth/user-disabled']) {
    const state = fixture({ verificationError, pending: true });
    assert.equal((await state.POST(state.request)).status, 401);
    assert.deepEqual(state.deleted, []);
  }
});
test('a deleted Auth account can finish only its recorded cleanup request', async () => {
  const absent = fixture({ verificationError: 'auth/user-not-found' });
  assert.equal((await absent.POST(absent.request)).status, 401);
  const pending = fixture({ verificationError: 'auth/user-not-found', pending: true });
  assert.equal((await pending.POST(pending.request)).status, 200);
});
