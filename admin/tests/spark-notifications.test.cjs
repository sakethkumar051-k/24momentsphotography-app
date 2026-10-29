const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function handler(name, seed, options = {}) {
  const records = new Map(Object.entries(seed));
  let pushFails = !!options.failPush;
  let pushCount = 0;
  let signalPush, releasePush;
  const pushStarted = new Promise(resolve => { signalPush = resolve; });
  const pushGate = options.holdPush ? new Promise(resolve => { releasePush = resolve; }) : Promise.resolve();
  let queue = Promise.resolve();
  const reference = (collection, id = `new-${records.size}`) => ({
    path: `${collection}/${id}`, id,
    get: async () => ({ exists: records.has(`${collection}/${id}`), data: () => records.get(`${collection}/${id}`) }),
    update: async data => records.set(`${collection}/${id}`, { ...records.get(`${collection}/${id}`), ...data }),
  });
  const db = {
    collection: collection => ({ doc: id => reference(collection, id), where: (field, _op, value) => ({ collection, field, value }) }),
    runTransaction: callback => {
      const run = queue.then(async () => {
      const writes = [];
      const result = await callback({
        get: async ref => {
          if (ref.collection) return { docs: [...records].filter(([key, value]) => key.startsWith(ref.collection + '/') && value[ref.field] === ref.value).map(([key, value]) => ({ id: key.split('/').at(-1), ref: reference(ref.collection, key.split('/').at(-1)), data: () => value })) };
          return { exists: records.has(ref.path), data: () => records.get(ref.path) };
        },
        update: (ref, data) => writes.push([ref.path, { ...records.get(ref.path), ...data }]),
        create: (ref, data) => writes.push([ref.path, data]),
      });
      if (options.failNotificationPersistence && writes.some(([key]) => key.startsWith('notifications/'))) throw new Error('notification commit failed');
      for (const [key, value] of writes) records.set(key, value);
      return result;
      });
      queue = run.catch(() => {});
      return run;
    },
  };
  class FnError extends Error { constructor(message, status) { super(message); this.status = status; } }
  const modules = {
    '@/lib/firebase-admin': { adminDb: db },
    './firebase-admin': { adminDb: db, adminMessaging: { send: async () => { pushCount++; signalPush(); await pushGate; if (pushFails) throw new Error('FCM unavailable'); } } },
    '@/lib/api-fn': { FnError, defineFn: (fn, { schema }) => (ctx, input) => fn(ctx, schema.parse(input)) },
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'now' } },
  };
  function load(file) {
    const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), { compilerOptions: { module: 1, target: 7 } }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', source)(name => name === '@/lib/transaction-notifications' ? load('lib/transaction-notifications.ts') : modules[name] || require(name), module, module.exports);
    return module.exports;
  }
  return { POST: load(`app/api/fn/${name}/route.ts`).POST, records,
    allowPush: () => { pushFails = false; }, pushStarted, releasePush: () => releasePush?.(), get pushCount() { return pushCount; },
    get notifications() { return [...records].filter(([key]) => key.startsWith('notifications/')).map(([, data]) => [data.userId, data.title, data.body, data.data]); },
  };
}
test('booking acceptance and assignment persist and notify once without Cloud Functions', async () => {
  const state = handler('updateBooking', {
    'users/customer': { role: 'customer', isActive: true },
    'bookings/job': { customerId: 'customer', serviceType: 'portrait', status: 'pending', assignedPhotographerId: null },
    'users/crew': { name: 'Real crew name', role: 'photographer', isActive: true },
  });
  const input = { bookingId: 'job', updates: { status: 'confirmed', assignedPhotographerId: 'crew', assignedPhotographerName: 'Untrusted client name' } };
  await state.POST({ uid: 'admin', role: 'admin' }, input);
  assert.equal(state.records.get('bookings/job').assignedPhotographerName, 'Real crew name');
  assert.equal(state.records.get('bookings/job').status, 'confirmed');
  assert.equal(state.notifications.length, 2);
  await state.POST({ uid: 'admin', role: 'admin' }, input);
  assert.equal(state.notifications.length, 2);
});

test('a failed push keeps one saved alert and the same request can finish delivery', async () => {
  const state = handler('updateBooking', {
    'users/customer': { role: 'customer', isActive: true, fcmToken: 'test-device' },
    'bookings/job': { customerId: 'customer', status: 'pending' },
  }, { failPush: true });
  const input = { bookingId: 'job', updates: { status: 'confirmed' } };
  await state.POST({ uid: 'owner', role: 'admin' }, input);
  assert.equal(state.records.get('bookings/job').status, 'confirmed');
  const notification = [...state.records].find(([key]) => key.startsWith('notifications/'));
  assert.equal(notification[1].pushStatus, 'pending');
  state.allowPush();
  await state.POST({ uid: 'owner', role: 'admin' }, input);
  assert.equal(state.records.get(notification[0]).pushStatus, 'sent');
  assert.equal(state.notifications.length, 1);
});
test('crew can start their assigned booking, but cannot set prices or alter another job', async () => {
  const state = handler('updateBooking', { 'users/customer': { role: 'customer', isActive: true }, 'users/crew': { role: 'photographer', isActive: true }, 'bookings/job': { customerId: 'customer', status: 'confirmed', assignedPhotographerId: 'crew' } });
  await assert.rejects(state.POST({ uid: 'other', role: 'photographer' }, { bookingId: 'job', updates: { status: 'in_progress' } }));
  await assert.rejects(state.POST({ uid: 'crew', role: 'photographer' }, { bookingId: 'job', updates: { price: 100 } }));
  await state.POST({ uid: 'crew', role: 'photographer' }, { bookingId: 'job', updates: { status: 'in_progress' } });
  assert.equal(state.records.get('bookings/job').status, 'in_progress');
  assert.equal(state.notifications[0][3].type, 'session_in_progress');
});
test('releasing photos updates delivery and booking together and notifies only on a transition', async () => {
  const state = handler('setDeliveryReleased', {
    'users/customer': { role: 'customer', isActive: true },
    'deliveries/photos': { bookingId: 'job', released: false, photoUrls: ['photo'] },
    'bookings/job': { customerId: 'customer', deliveryStatus: 'uploaded' },
  });
  await state.POST({ role: 'admin' }, { deliveryId: 'photos', released: true });
  assert.equal(state.records.get('deliveries/photos').released, true);
  assert.equal(state.records.get('bookings/job').deliveryStatus, 'released');
  assert.equal(state.notifications[0][0], 'customer');
  assert.equal(state.notifications[0][3].type, 'photos_ready');
  await state.POST({ role: 'admin' }, { deliveryId: 'photos', released: true });
  assert.equal(state.notifications.length, 1);
  await state.POST({ role: 'admin' }, { deliveryId: 'photos', released: false });
  assert.equal(state.records.get('bookings/job').deliveryStatus, 'uploaded');
  assert.equal(state.notifications.length, 1);
});

test('a notification persistence failure rolls back the booking change', async () => {
  const state = handler('updateBooking', {
    'users/customer': { role: 'customer', isActive: true },
    'bookings/job': { customerId: 'customer', status: 'pending' },
  }, { failNotificationPersistence: true });
  await assert.rejects(state.POST({ uid: 'owner', role: 'admin' }, { bookingId: 'job', updates: { status: 'confirmed' } }));
  assert.equal(state.records.get('bookings/job').status, 'pending');
  assert.equal(state.notifications.length, 0);
});

test('starting work retries the same committed session and completing work is atomic', async () => {
  const state = handler('updateBooking', {
    'users/customer': { role: 'customer', isActive: true }, 'users/crew': { role: 'photographer', isActive: true },
    'bookings/job': { customerId: 'customer', status: 'confirmed', assignedPhotographerId: 'crew' },
  });
  const ctx = { uid: 'crew', role: 'photographer' };
  const first = await state.POST(ctx, { bookingId: 'job', updates: { status: 'in_progress' } });
  const retry = await state.POST(ctx, { bookingId: 'job', updates: { status: 'in_progress' } });
  assert.equal(first.workLogId, retry.workLogId);
  assert.equal([...state.records.keys()].filter(key => key.startsWith('workLogs/')).length, 1);
  await state.POST(ctx, { bookingId: 'job', updates: { status: 'completed' }, workLog: { id: first.workLogId, hoursWorked: 2.5, notes: 'Done' } });
  assert.equal(state.records.get('bookings/job').status, 'completed');
  assert.equal(state.records.get('workLogs/' + first.workLogId).hoursWorked, 2.5);
});

test('overlapping retries lease one pending push rather than sending it twice', async () => {
  const state = handler('updateBooking', {
    'users/customer': { role: 'customer', isActive: true, fcmToken: 'device' },
    'bookings/job': { customerId: 'customer', status: 'pending' },
  }, { holdPush: true });
  const input = { bookingId: 'job', updates: { status: 'confirmed' } };
  const first = state.POST({ uid: 'owner', role: 'admin' }, input);
  await state.pushStarted;
  await state.POST({ uid: 'owner', role: 'admin' }, input);
  assert.equal(state.pushCount, 1);
  state.releasePush();
  await first;
});

test('hiding a delivery preserves cancellation when an earlier push finishes', async () => {
  const state = handler('setDeliveryReleased', {
    'users/customer': { role: 'customer', isActive: true, fcmToken: 'device' },
    'bookings/job': { customerId: 'customer', deliveryStatus: 'uploaded' },
    'deliveries/photos': { bookingId: 'job', released: false, photoUrls: ['photo'] },
  }, { holdPush: true });
  const first = state.POST({ role: 'admin' }, { deliveryId: 'photos', released: true });
  await state.pushStarted;
  await state.POST({ role: 'admin' }, { deliveryId: 'photos', released: false });
  state.releasePush();
  await first;
  const notice = [...state.records].find(([key]) => key.startsWith('notifications/'))[1];
  assert.equal(notice.pushStatus, 'cancelled');
  assert.equal(state.records.get('deliveries/photos').released, false);
});
test('admin can revise requested services without changing accepted quotation; crew cannot edit requirements', async () => {
  const seed = { 'users/customer': {role:'customer', isActive:true}, 'bookings/job': {customerId:'customer',status:'confirmed',assignedPhotographerId:'crew',quotation:{status:'accepted',totalAmount:5000},serviceRequirements:{photography:1}} };
  const h = handler('updateBooking', seed);
  const updates = {serviceRequirements:{photography:3,cinematic:1},customLabel:'Family ceremony'};
  await h.POST({uid:'owner',role:'admin'},{bookingId:'job',updates});
  assert.deepEqual(h.records.get('bookings/job').serviceRequirements,updates.serviceRequirements);
  assert.equal(h.records.get('bookings/job').quotation.totalAmount,5000);
  await assert.rejects(h.POST({uid:'crew',role:'photographer'},{bookingId:'job',updates}));
  await assert.rejects(async()=>h.POST({uid:'owner',role:'admin'},{bookingId:'job',updates:{serviceRequirements:{drone:100}}}));
});
