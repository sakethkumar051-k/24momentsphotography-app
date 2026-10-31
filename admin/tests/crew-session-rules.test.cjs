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
