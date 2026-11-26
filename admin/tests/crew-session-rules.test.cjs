const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

test('crew session transactions can read their missing deterministic log without reading another member logs', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST,
}, async () => {
  const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
  const sdk = require(require.resolve('firebase/firestore', { paths: [path.dirname(require.resolve('@firebase/rules-unit-testing'))] }));
  const { doc, setDoc, getDoc, runTransaction } = sdk;
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: `demo-crew-sessions-${process.pid}`, firestore: {
    host, port: Number(port), rules: fs.readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8'),
  } });
  try {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users/crew'), { role: 'photographer', isActive: true });
      await setDoc(doc(db, 'users/customer'), { role: 'customer', isActive: true });
      await setDoc(doc(db, 'users/inactive'), { role: 'photographer', isActive: false });
      await setDoc(doc(db, 'workLogs/crew__wedding__other__e1'), { photographerId: 'someoneElse', notes: 'Private notes' });
    });
    const crew = env.authenticatedContext('crew').firestore();
    await assertSucceeds(runTransaction(crew, async tx => {
      const ref = doc(crew, 'workLogs/crew__wedding__w1__e1');
      const existing = await tx.get(ref);
      if (!existing.exists()) tx.set(ref, { photographerId: 'crew', weddingId: 'w1', weddingEventId: 'e1', submittedAt: null });
    }));
    await assertFails(getDoc(doc(crew, 'workLogs/other__wedding__w1__e1')));
    await assertFails(getDoc(doc(crew, 'workLogs/crew__wedding__other__e1')));
    await assertFails(getDoc(doc(env.authenticatedContext('customer').firestore(), 'workLogs/customer__wedding__w1__e1')));
    await assertFails(getDoc(doc(env.authenticatedContext('inactive').firestore(), 'workLogs/inactive__wedding__w1__e1')));
  } finally {
    await env.clearFirestore();
    await env.cleanup();
  }
});

test('crew can start a wedding function that has no delivery or notes fields yet', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST,
}, async () => {
  const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
  const sdk = require(require.resolve('firebase/firestore', { paths: [path.dirname(require.resolve('@firebase/rules-unit-testing'))] }));
  const { doc, setDoc, runTransaction, serverTimestamp, updateDoc } = sdk;
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: `demo-crew-start-${process.pid}`, firestore: {
    host, port: Number(port), rules: fs.readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8'),
  } });
  try {
    // A minimal function like the ones created by older app versions or by the
    // studio before delivery: no photosDelivered / videosDelivered / notes / quotedPrice.
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users/crew'), { role: 'photographer', isActive: true });
      await setDoc(doc(db, 'weddings/w1'), { customerId: 'c1', status: 'active' });
      await setDoc(doc(db, 'weddings/w1/events/e1'), {
        weddingId: 'w1', eventType: 'wedding', eventDate: null, location: 'Hyderabad', status: 'team_assigned',
        brideSide: { teamLeadId: null, photographerIds: ['crew'], videographerIds: [] },
        groomSide: { teamLeadId: null, photographerIds: [], videographerIds: [] },
      });
    });
    const crew = env.authenticatedContext('crew').firestore();
    const eventRef = doc(crew, 'weddings/w1/events/e1');
    const logRef = doc(crew, 'workLogs/crew__wedding__w1__e1');
    await assertSucceeds(runTransaction(crew, async tx => {
      await tx.get(eventRef);
      await tx.get(logRef);
      tx.set(logRef, { parentType: 'weddingEvent', parentId: 'w1__e1', weddingId: 'w1', weddingEventId: 'e1', photographerId: 'crew', hoursWorked: 0, gpsLog: [], notes: '', submittedAt: null, startedAt: serverTimestamp() });
      tx.update(eventRef, { status: 'in_progress', updatedAt: serverTimestamp() });
    }));
    // Crew still cannot mark photos delivered themselves.
    await assertFails(updateDoc(eventRef, { photosDelivered: true }));
  } finally {
    await env.clearFirestore();
    await env.cleanup();
  }
});
