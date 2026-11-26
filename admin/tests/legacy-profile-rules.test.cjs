const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

// Older and studio-created profiles can lack `uid` and `isActive`. The mobile
// app's profile edit, push-token registration, and logout token clear must
// still work on them instead of failing with a rules evaluation error.
test('profiles missing uid or isActive can still edit details and push tokens, but not privileged fields', {
  skip: !process.env.FIRESTORE_EMULATOR_HOST,
}, async () => {
  const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
  const sdk = require(require.resolve('firebase/firestore', { paths: [path.dirname(require.resolve('@firebase/rules-unit-testing'))] }));
  const { doc, setDoc, updateDoc, serverTimestamp } = sdk;
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: `demo-legacy-profile-${process.pid}`, firestore: {
    host, port: Number(port), rules: fs.readFileSync(path.join(__dirname, '../../firestore.rules'), 'utf8'),
  } });
  try {
    await env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users/noUid'), { role: 'customer', name: 'Old', phone: '9876543210' });
      await setDoc(doc(db, 'users/noActive'), { uid: 'noActive', role: 'photographer', name: 'Crew' });
      await setDoc(doc(db, 'users/off'), { uid: 'off', role: 'customer', name: 'Off', isActive: false });
    });
    for (const uid of ['noUid', 'noActive']) {
      const db = env.authenticatedContext(uid).firestore();
      const ref = doc(db, 'users', uid);
      await assertSucceeds(updateDoc(ref, { name: 'New name', phone: '9123456789', updatedAt: serverTimestamp() }));
      await assertSucceeds(updateDoc(ref, { fcmToken: 'device-token', updatedAt: serverTimestamp() }));
      await assertSucceeds(updateDoc(ref, { fcmToken: null, updatedAt: serverTimestamp() }));
      await assertFails(updateDoc(ref, { role: 'admin' }));
      await assertFails(updateDoc(ref, { uid: 'someoneElse' }));
      await assertFails(updateDoc(ref, { isActive: 'yes' }));
    }
    // Self-deactivation stays one-way.
    const noActive = env.authenticatedContext('noActive').firestore();
    await assertSucceeds(updateDoc(doc(noActive, 'users/noActive'), { isActive: false, deletedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(noActive, 'users/noActive'), { isActive: true }));
    await assertFails(updateDoc(doc(env.authenticatedContext('off').firestore(), 'users/off'), { isActive: true }));
  } finally {
    await env.clearFirestore();
    await env.cleanup();
  }
});
