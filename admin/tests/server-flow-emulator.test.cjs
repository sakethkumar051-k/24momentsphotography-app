const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

test('real Firestore transactions preserve schedule caps, quote acceptance and progress history', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST,
}, async () => {
  const { initializeApp, deleteApp } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  const projectId = `demo-server-flow-${process.pid}`;
  // The emulator uses the explicit demo project; Admin SDK requires a supported
  // credential class even though the emulator does not authenticate requests.
  const app = initializeApp({ projectId }, projectId);
  const db = getFirestore(app);
  class FnError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
  const modules = {
    '@/lib/firebase-admin': { adminDb: db },
    '@/lib/api-fn': { FnError, defineFn: (fn, options) => async (ctx, input) => fn(ctx, options.schema.parse(input)) },
    '@/lib/notifications': { sendPushNotification: async () => {}, notifyAllAdmins: async () => {} },
  };
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const mod = { exports: {} }; cache.set(file, mod.exports);
    const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: 1, target: 7 } }).outputText;
    new Function('require', 'module', 'exports', compiled)(name => modules[name] || (name.startsWith('@/lib/')
      ? load(path.resolve(__dirname, '../lib', name.slice(6) + '.ts')) : require(name)), mod, mod.exports);
    return mod.exports;
  }
  const invoke = (name, input, uid = 'owner') => load(path.resolve(__dirname, '../app/api/fn', name, 'route.ts')).POST({ uid, role: uid === 'owner' ? 'admin' : 'customer' }, input);
  try {
    await db.doc('users/owner').set({ role: 'admin', isActive: true });
    for (const kind of ['booking', 'wedding']) {
      const collection = kind === 'booking' ? 'bookings' : 'weddings';
      await db.doc(`${collection}/${kind}`).set({ status: kind === 'booking' ? 'confirmed' : 'active',
        customerId: 'customer', quotation: { status: 'accepted', totalAmount: 10000 },
        advance: { status: 'paid', amount: 2000, paidAmount: 2000 }, totalInstallments: 0 });
      const results = await Promise.allSettled([1, 2].map(installmentNumber => invoke(kind === 'booking' ? 'createBookingInstallment' : 'createInstallment', {
        [`${kind}Id`]: kind, amount: 5000, installmentNumber,
      })));
      assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
      assert.equal((await db.doc(`${collection}/${kind}`).get()).data().totalInstallments, 1);
    }
    await db.doc('bookings/quote').set({ status: 'pending', customerId: 'customer', quotation: { status: 'sent', version: 1, totalAmount: 10000 } });
    await Promise.all([invoke('acceptBookingQuotation', { bookingId: 'quote', expectedVersion: 1 }, 'customer'), invoke('acceptBookingQuotation', { bookingId: 'quote', expectedVersion: 1 }, 'customer')]);
    assert.equal((await db.doc('bookings/quote').get()).data().quotation.status, 'accepted');
    await assert.rejects(invoke('sendBookingQuotation', { bookingId: 'quote', lineItems: [{ label: 'New terms', amount: 20000 }] }), /Cannot send/i);
    await invoke('setProgressStage', { target: 'booking', bookingId: 'booking', stage: 'preparing' });
    await invoke('setProgressStage', { target: 'booking', bookingId: 'booking', stage: 'crew_dispatched' });
    assert.deepEqual((await db.doc('bookings/booking').get()).data().progress.history.map(row => row.stage), ['preparing', 'crew_dispatched']);
  } finally {
    // Only collections in this test's unique demo project are removed.
    for (const collection of ['bookings', 'weddings', 'installments', 'users']) await db.recursiveDelete(db.collection(collection));
    await deleteApp(app);
  }
});
