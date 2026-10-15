const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function fixture(options = {}) {
  const records = new Map([
    ['users/customer', { uid: 'customer', role: options.role || 'customer', name: 'Private name', email: 'private@example.test', phone: '9999999999', fcmToken: 'device', isActive: true }],
    ['notifications/notice', { userId: 'customer' }],
    ['notifications/other', { userId: 'another' }],
    ['bookings/retained', { customerId: 'customer', status: 'completed' }],
  ]);
  let authExists = true;
  let cleanupFails = !!options.failCleanup;
  function ref(key) {
    return { path: key, id: key.split('/').at(-1),
      get: async () => ({ exists: records.has(key), data: () => records.get(key) }),
      set: async data => { if (cleanupFails && key.startsWith('users/')) throw new Error('cleanup failed'); records.set(key, data); },
      update: async data => records.set(key, { ...records.get(key), ...data }),
    };
  }
  const db = {
    collection: name => ({ doc: id => ref(`${name}/${id}`), where: (field, _op, value) => ({ limit: () => ({ get: async () => {
      const docs = [...records].filter(([key, data]) => key.startsWith(`${name}/`) && data[field] === value).map(([key]) => ({ ref: ref(key) }));
      return { docs, empty: docs.length === 0 };
    } }) }) }),
    runTransaction: async callback => callback({ get: ref => ref.get(), create: (ref, data) => records.set(ref.path, data) }),
    batch: () => { const keys = []; return { delete: ref => keys.push(ref.path), commit: async () => keys.forEach(key => records.delete(key)) }; },
  };
  const modules = {
    './firebase-admin': { adminDb: db, adminAuth: { deleteUser: async () => { if (options.failAuth) throw new Error('auth unavailable'); authExists = false; } } },
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'now' } },
    './api-fn': { FnError: class extends Error { constructor(message, status) { super(message); this.status = status; } } },
  };
  const file = path.join(__dirname, '../lib/account-deletion.ts');
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: 1, target: 7 } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(name => modules[name] || require(name), module, module.exports);
  return { ...module.exports, records, authExists: () => authExists, allowCleanup: () => { cleanupFails = false; } };
}

test('deletion removes sign-in, profile details and alerts while retaining studio booking records', async () => {
  const state = fixture();
  await state.deleteCustomerAccount('customer');
  assert.equal(state.authExists(), false);
  const profile = state.records.get('users/customer');
  assert.equal(profile.isActive, false);
  for (const key of ['email', 'phone', 'fcmToken', 'profilePhotoUrl']) assert.equal(profile[key] ?? null, null);
  assert.equal(state.records.has('notifications/notice'), false);
  assert.equal(state.records.has('notifications/other'), true);
  assert.equal(state.records.has('bookings/retained'), true);
  assert.equal(state.records.get('accountDeletions/customer').status, 'completed');
  await state.deleteCustomerAccount('customer');
});

test('an Auth failure leaves the customer profile active and retryable', async () => {
  const state = fixture({ failAuth: true });
  await assert.rejects(state.deleteCustomerAccount('customer'), /auth unavailable/);
  assert.equal(state.records.get('users/customer').isActive, true);
  assert.equal(state.records.get('users/customer').name, 'Private name');
  assert.equal(state.records.get('accountDeletions/customer').status, 'retry');
});

test('a cleanup failure remains queued and a studio retry completes it', async () => {
  const state = fixture({ failCleanup: true });
  await assert.rejects(state.deleteCustomerAccount('customer'), /cleanup failed/);
  assert.equal(state.authExists(), false);
  assert.equal(state.records.get('accountDeletions/customer').status, 'pending');
  state.allowCleanup();
  await state.finishCustomerAccountDeletion('customer');
  assert.equal(state.records.get('accountDeletions/customer').status, 'completed');
});

test('crew accounts and requests without customer consent cannot be deleted through this flow', async () => {
  const state = fixture({ role: 'admin' });
  await assert.rejects(state.deleteCustomerAccount('customer'), /customer/i);
  assert.equal(state.authExists(), true);
  await assert.rejects(state.finishCustomerAccountDeletion('unrequested'), /request/i);
});
