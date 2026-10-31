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
    ...Object.entries(options.seed || {}),
  ]);
  const deletedObjects = [];
  let authExists = true;
  let cleanupFails = !!options.failCleanup;
  function ref(key) {
    return { path: key, id: key.split('/').at(-1),
      get: async () => ({ id: key.split('/').at(-1), ref: ref(key), exists: records.has(key), data: () => records.get(key) }),
      set: async data => { if (cleanupFails && key.startsWith('users/')) throw new Error('cleanup failed'); records.set(key, data); },
      update: async data => records.set(key, { ...records.get(key), ...data }),
      delete: async () => records.delete(key),
      collection: name => collection(`${key}/${name}`),
    };
  }
  function collection(name, filters = [], count = Infinity) {
    return { doc: id => ref(`${name}/${id}`),
      where: (field, op, value) => collection(name, [...filters, [field, op, value]], count),
      limit: n => collection(name, filters, n),
      get: async () => {
        const docs = [...records].filter(([key, data]) => key.startsWith(`${name}/`) && !key.slice(name.length + 1).includes('/') &&
          filters.every(([field, op, value]) => op === 'array-contains' ? data[field]?.includes(value) : data[field] === value))
          .slice(0, count).map(([key, data]) => ({ id: key.split('/').at(-1), ref: ref(key), data: () => data }));
        return { docs, empty: docs.length === 0 };
      },
    };
  }
  const db = {
    collection,
    runTransaction: async callback => callback({ get: ref => ref.get(), create: (ref, data) => records.set(ref.path, data) }),
    batch: () => { const actions = []; return {
      delete: ref => actions.push(() => records.delete(ref.path)),
      update: (ref, data) => actions.push(() => ref.update(data)),
      set: (ref, data) => actions.push(() => ref.set(data)),
      commit: async () => { for (const action of actions) await action(); },
    }; },
  };
  const modules = {
    './firebase-admin': { adminDb: db, adminAuth: { deleteUser: async () => { if (options.failAuth) throw new Error('auth unavailable'); authExists = false; } } },
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'now' } },
    './api-fn': { FnError: class extends Error { constructor(message, status) { super(message); this.status = status; } } },
    './r2': { R2_PUBLIC_URL: 'https://media.example.test', mediaStorageConfigured: () => options.storageConfigured !== false,
      deleteObject: async key => { if (options.failMedia) throw new Error('media unavailable'); deletedObjects.push(key); } },
  };
  const file = path.join(__dirname, '../lib/account-deletion.ts');
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: 1, target: 7 } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(name => modules[name] || require(name), module, module.exports);
  return { ...module.exports, records, deletedObjects, authExists: () => authExists, allowCleanup: () => { cleanupFails = false; }, allowMedia: () => { options.failMedia = false; options.storageConfigured = true; } };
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

test('deletion removes own contact copies and all three chat paths without touching other customer records', async () => {
  const state = fixture({ seed: {
    'bookings/retained': { customerId: 'customer', customerName: 'Private name', customerPhone: '9999999999', notes: 'Private note', status: 'completed', quotation: { totalAmount: 10000 } },
    'bookings/retained/messages/m1': { senderId: 'customer', text: 'Private booking chat' },
    'weddings/own': { customerId: 'customer', customerPhone: '9999999999', brideName: 'Private bride', groomName: 'Private groom', status: 'active' },
    'weddings/own/messages/m1': { text: 'Private couple chat' },
    'weddings/own/events/e1': { customerPhone: '9999999999', brideName: 'Private bride', notes: 'Private instructions' },
    'weddings/own/events/e1/messages/m1': { text: 'Private crew chat' },
    'changeRequests/own': { customerId: 'customer', reason: 'Private reason' },
    'ratings/own': { customerId: 'customer', feedback: 'Private rating' },
    'weddingInquiryRequests/own': { uid: 'customer', fingerprint: 'Private enquiry' },
    'bookings/other': { customerId: 'another', customerPhone: '8888888888', customerName: 'Other name' },
    'bookings/other/messages/m1': { text: 'Other chat' },
    'payments/ledger': { customerId: 'customer', amount: 2000, status: 'paid' },
  } });
  await state.deleteCustomerAccount('customer');
  assert.equal(state.records.get('bookings/retained').customerPhone, '');
  assert.equal(state.records.get('bookings/retained').customerName, 'Deleted account');
  assert.equal(state.records.get('bookings/retained').notes, '');
  assert.equal(state.records.get('bookings/retained').quotation.totalAmount, 10000);
  assert.equal(state.records.get('weddings/own/events/e1').customerPhone, '');
  for (const key of ['bookings/retained/messages/m1', 'weddings/own/messages/m1', 'weddings/own/events/e1/messages/m1', 'changeRequests/own', 'ratings/own', 'weddingInquiryRequests/own']) assert.equal(state.records.has(key), false, key);
  assert.equal(state.records.get('bookings/other').customerPhone, '8888888888');
  assert.equal(state.records.has('bookings/other/messages/m1'), true);
  assert.equal(state.records.get('payments/ledger').amount, 2000);
});

test('owned delivery data and objects are deleted once while another customer media survives', async () => {
  const state = fixture({ seed: {
    'deliveries/own': { bookingId: 'retained', r2Keys: ['deliveries/retained/photo.jpg'], photoUrls: ['https://media.example.test/deliveries/retained/photo.jpg'], selectedPhotoUrls: ['private'] },
    'bookings/other': { customerId: 'another' },
    'deliveries/other': { bookingId: 'other', r2Keys: ['deliveries/other/photo.jpg'] },
  } });
  await state.deleteCustomerAccount('customer');
  assert.equal(state.records.has('deliveries/own'), false);
  assert.equal(state.records.has('deliveries/other'), true);
  assert.deepEqual(state.deletedObjects, ['deliveries/retained/photo.jpg']);
  await state.finishCustomerAccountDeletion('customer');
  assert.deepEqual(state.deletedObjects, ['deliveries/retained/photo.jpg']);
});

test('unavailable media storage keeps a durable retry after account and Firestore personal data are removed', async () => {
  const state = fixture({ storageConfigured: false, seed: {
    'deliveries/own': { bookingId: 'retained', photoUrls: ['https://media.example.test/deliveries/retained/legacy.jpg'], r2Keys: [] },
  } });
  await state.deleteCustomerAccount('customer');
  assert.equal(state.authExists(), false);
  assert.equal(state.records.has('deliveries/own'), false);
  assert.equal(state.records.get('accountDeletions/customer').status, 'retry');
  assert.equal(state.records.get('accountDeletions/customer').firestoreCleanupCompleted, true);
  state.allowMedia();
  await state.finishCustomerAccountDeletion('customer');
  assert.deepEqual(state.deletedObjects, ['deliveries/retained/legacy.jpg']);
  assert.equal(state.records.get('accountDeletions/customer').status, 'completed');
  assert.equal(state.records.get('accountDeletions/customer').mediaCleanupPending, false);
});

test('a shared media object belonging to another customer is preserved', async () => {
  const state = fixture({ seed: {
    'deliveries/own': { bookingId: 'retained', r2Keys: ['deliveries/shared/photo.jpg'] },
    'bookings/other': { customerId: 'another' },
    'deliveries/other': { bookingId: 'other', photoUrls: ['https://media.example.test/deliveries/shared/photo.jpg'] },
  } });
  await state.deleteCustomerAccount('customer');
  assert.equal(state.records.has('deliveries/own'), false);
  assert.equal(state.records.has('deliveries/other'), true);
  assert.deepEqual(state.deletedObjects, []);
});

test('a failed media deletion is retryable after Firestore links have been removed', async () => {
  const state = fixture({ failMedia: true, seed: {
    'deliveries/own': { bookingId: 'retained', r2Keys: ['deliveries/retained/photo.jpg'] },
  } });
  await state.deleteCustomerAccount('customer');
  assert.equal(state.records.get('accountDeletions/customer').cleanupStage, 'media');
  assert.equal(state.records.has('deliveries/own'), false);
  state.allowMedia();
  await state.finishCustomerAccountDeletion('customer');
  assert.deepEqual(state.deletedObjects, ['deliveries/retained/photo.jpg']);
  assert.equal(state.records.get('accountDeletions/customer').status, 'completed');
});

test('legacy completed deletions can finish personal-data cleanup and clear booking instructions', async () => {
  const state = fixture({ seed: {
    'accountDeletions/customer': { uid: 'customer', requestedByUid: 'customer', status: 'completed' },
    'bookings/retained': { customerId: 'customer', specialRequests: 'Private accessibility and family information', customerName: 'Private name', status: 'completed' },
    'bookings/retained/messages/private': { text: 'Private message' },
  } });
  await state.finishCustomerAccountDeletion('customer');
  assert.equal(state.records.get('bookings/retained').customerName, 'Deleted account');
  assert.equal(state.records.get('bookings/retained').specialRequests, '');
  assert.equal(state.records.has('bookings/retained/messages/private'), false);
  assert.equal(state.records.get('accountDeletions/customer').cleanupVersion, 2);
});
