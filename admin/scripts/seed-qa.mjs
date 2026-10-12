/** Expand the disposable emulator studio to at least ten accounts per role. */
import { createRequire } from 'node:module';
import { assertQaSeedTarget } from '../lib/emulator-target.ts';

assertQaSeedTarget(
  process.env.FIREBASE_PROJECT_ID,
  process.env.FIREBASE_AUTH_EMULATOR_HOST,
  process.env.FIRESTORE_EMULATOR_HOST,
);

const require = createRequire(import.meta.url);
const admin = require('firebase-admin');
admin.initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID });
const auth = admin.auth();
const db = admin.firestore();
const password = process.env.QA_SAMPLE_PASSWORD || 'Test1234!';

async function ensureAccount(role, index) {
  const prefix = { customer: 'customer', photographer: 'photo', videographer: 'video', team_lead: 'lead', editor: 'editor', admin: 'admin' }[role];
  const email = `${prefix}${index}@demo.24m`;
  const name = `QA ${role.replace('_', ' ')} ${index}`;
  let user;
  try {
    user = await auth.getUserByEmail(email);
  } catch (error) {
    if (error.code !== 'auth/user-not-found') throw error;
    user = await auth.createUser({ email, password, displayName: name, emailVerified: true });
  }
  await auth.setCustomUserClaims(user.uid, { role });
  await db.collection('users').doc(user.uid).set({
    uid: user.uid, role, name, email, isActive: true,
    phone: `9000${String(index).padStart(6, '0')}`,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
  return user.uid;
}

for (const role of ['customer', 'photographer', 'videographer', 'team_lead', 'editor']) {
  const created = [];
  for (let i = 1; i <= 10; i++) created.push(await ensureAccount(role, i));
  console.log(`${role}: ${created.length} emulator accounts ready`);
}
await ensureAccount('admin', 1);
console.log('admin: 1 emulator account ready');
