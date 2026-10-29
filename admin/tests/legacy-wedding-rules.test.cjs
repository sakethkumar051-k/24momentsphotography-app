const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

test('installed legacy apps can batch an enquiry but cannot assign crew or manufacture commercial state', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST,
}, async () => {
  const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
  const sdk = require(require.resolve('firebase/firestore', { paths: [path.dirname(require.resolve('@firebase/rules-unit-testing'))] }));
  const { doc, setDoc, writeBatch, serverTimestamp, Timestamp } = sdk;
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: 'demo-release-legacy-20261029', firestore: { host, port: Number(port), rules: fs.readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8') } });
  const eventTypes = ['engagement', 'haldi', 'mehendi', 'sangeet', 'wedding', 'reception', 'post_wedding_shoot', 'other'];
  const empty = { teamLeadId: null, teamLeadName: null, photographerIds: [], photographerNames: [], videographerIds: [], videographerNames: [] };
  const date = Timestamp.fromMillis(Date.UTC(2027, 0, 15));
  const wedding = () => ({ customerId: 'customer', customerName: 'Legacy Customer', customerPhone: '9876543210', brideName: 'Bride', groomName: 'Groom', brideSideContact: null, groomSideContact: null, weddingDate: date, primaryLocation: 'Venue', status: 'inquiry', quotation: { status: 'draft', totalAmount: null, notes: '', createdAt: null, sentAt: null, acceptedAt: null, version: 0 }, advance: { status: 'not_requested', amount: null, paidAmount: null, razorpayOrderId: null, razorpayPaymentId: null, requestedAt: null, paidAt: null }, totalInstallments: 0, paidInstallmentsCount: 0, deliverables: { cameras: 0, photos: true, videos: false, album: false, droneShots: false, cinematicFilm: false }, notes: '', requestedEvents: eventTypes.map(eventType => ({ eventType, customLabel: null, eventDate: date, location: 'Venue' })), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  const event = (weddingId, eventType = 'wedding') => ({ weddingId, eventType, customLabel: null, eventDate: date, startTime: '', endTime: '', location: 'Venue', locationCoords: null, status: 'scheduled', brideName: 'Bride', groomName: 'Groom', customerName: 'Legacy Customer', customerPhone: '9876543210', brideSide: empty, groomSide: empty, quotedPrice: null, photosDelivered: false, videosDelivered: false, notes: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  try {
    await env.withSecurityRulesDisabled(async ctx => {
      await setDoc(doc(ctx.firestore(), 'users/customer'), { role: 'customer', isActive: true });
      await setDoc(doc(ctx.firestore(), 'weddings/other'), { customerId: 'someone-else', status: 'inquiry' });
      await setDoc(doc(ctx.firestore(), 'weddings/sent'), { customerId: 'customer', status: 'quotation_sent' });
    });
    const db = env.authenticatedContext('customer').firestore();
    await assertSucceeds(setDoc(doc(db, 'weddings/parent-only'), wedding()));
    const batch = writeBatch(db);
    batch.set(doc(db, 'weddings/legacy'), wedding());
    eventTypes.forEach((type, i) => batch.set(doc(db, `weddings/legacy/events/e${i}`), event('legacy', type)));
    await assertSucceeds(batch.commit());
    for (const patch of [
      { quotation: { ...wedding().quotation, totalAmount: 100 } },
      { advance: { ...wedding().advance, paidAmount: 100 } },
      { requestedEvents: [{ eventType: 'wedding', customLabel: null, eventDate: date, location: 'Venue', serviceRequirements: { photography: -1 } }] },
      { totalInstallments: 2 },
    ]) await assertFails(setDoc(doc(db, 'weddings/invalid'), { ...wedding(), ...patch }));
    await assertFails(setDoc(doc(db, 'weddings/legacy/events/assigned'), { ...event('legacy'), brideSide: { ...empty, photographerIds: ['crew'] } }));
    await assertFails(setDoc(doc(db, 'weddings/legacy/events/priced'), { ...event('legacy'), quotedPrice: 100 }));
    await assertFails(setDoc(doc(db, 'weddings/legacy/events/quantities'), { ...event('legacy'), serviceRequirements: { photography: 2 } }));
    await assertFails(setDoc(doc(db, 'weddings/other/events/foreign'), event('other')));
    await assertFails(setDoc(doc(db, 'weddings/sent/events/late'), event('sent')));
  } finally { await env.clearFirestore(); await env.cleanup(); }
});
