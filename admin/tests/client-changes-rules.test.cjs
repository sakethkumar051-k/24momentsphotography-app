const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

test('shoot requests validate quantities and crew cannot rewrite requirements; storage writes use server validation', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST,
}, async () => {
  const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
  const sdk = require(require.resolve('firebase/firestore', { paths: [path.dirname(require.resolve('@firebase/rules-unit-testing'))] }));
  const { doc, setDoc, updateDoc } = sdk;
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: 'demo-client-changes-20261029', firestore: { host, port: Number(port), rules: fs.readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8') } });
  const base = { customerId: 'customer', status: 'pending', paymentStatus: 'unpaid', assignedPhotographerId: null };
  const team = { teamLeadId: null, photographerIds: ['crew'], videographerIds: [] };
  const event = { weddingId: 'w', eventType: 'wedding', eventDate: new Date(), startTime: '', endTime: '', location: 'Studio', status: 'scheduled', brideSide: team, groomSide: { ...team, photographerIds: [] }, quotedPrice: null, photosDelivered: false, videosDelivered: false, notes: '', serviceRequirements: { photography: 2 }, coverageSide: 'both' };
  try {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await Promise.all([
        setDoc(doc(db, 'users/customer'), { role: 'customer', isActive: true }),
        setDoc(doc(db, 'users/crew'), { role: 'photographer', isActive: true }),
        setDoc(doc(db, 'users/owner'), { role: 'admin', isActive: true }),
        setDoc(doc(db, 'weddings/w'), { customerId: 'customer', status: 'inquiry' }),
        setDoc(doc(db, 'weddings/w/events/e'), event),
      ]);
    });
    const customer = env.authenticatedContext('customer').firestore();
    const crew = env.authenticatedContext('crew').firestore();
    const owner = env.authenticatedContext('owner').firestore();
    await assertSucceeds(setDoc(doc(customer, 'bookings/legacy'), base));
    await assertSucceeds(setDoc(doc(customer, 'bookings/valid'), { ...base, serviceType: 'birthday_shoot', serviceRequirements: { photography: 2, cinematic: 1, album: 0 }, customLabel: null }));
    for (const value of [-1, 100, 1.5, '2']) await assertFails(setDoc(doc(customer, 'bookings/invalid'), { ...base, serviceRequirements: { photography: value } }));
    await assertFails(setDoc(doc(customer, 'bookings/unknown'), { ...base, serviceRequirements: { anything: 1 } }));
    await assertFails(setDoc(doc(customer, 'weddings/w/events/bad'), { ...event, coverageSide: 'all' }));
    await assertFails(setDoc(doc(customer, 'weddings/w/events/good'), { ...event, eventType: 'vratham' }));
    await assertFails(updateDoc(doc(crew, 'weddings/w/events/e'), { serviceRequirements: { photography: 99 } }));
    await assertSucceeds(updateDoc(doc(crew, 'weddings/w/events/e'), { status: 'in_progress' }));
    await assertFails(setDoc(doc(owner, 'storageRecords/bypass'), { diskName: 'Drive', sizeGb: -5 }));
    const wedding = { customerId: 'customer', status: 'inquiry', quotation: { status: 'draft' }, advance: { status: 'not_requested' } };
    await assertFails(setDoc(doc(customer, 'weddings/bad-requests'), { ...wedding, requestedEvents: [{ eventType: 'wedding', serviceRequirements: { drone: -1 } }] }));
    // Full 15-function enquiries go through the tested server route; clients
    // cannot bypass server validation by creating their own canonical records.
    await assertFails(setDoc(doc(customer, 'weddings/direct'), wedding));
  } finally {
    await env.clearFirestore();
    await env.cleanup();
  }
});
