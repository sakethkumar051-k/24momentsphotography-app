/** Expand the disposable emulator studio to at least ten accounts per role. */
import { createRequire } from 'node:module';
import { assertQaSeedTarget } from '../lib/emulator-target.ts';

assertQaSeedTarget(
  process.env.FIREBASE_PROJECT_ID,
  process.env.FIREBASE_AUTH_EMULATOR_HOST,
  process.env.FIRESTORE_EMULATOR_HOST,
);

const require = createRequire(import.meta.url);
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID });
const auth = getAuth();
const db = getFirestore();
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
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return user.uid;
}

const currentIds = new Set();
for (const role of ['customer', 'photographer', 'videographer', 'team_lead', 'editor']) {
  const created = [];
  for (let i = 1; i <= 10; i++) {
    const uid = await ensureAccount(role, i);
    created.push(uid);
    currentIds.add(uid);
  }
  console.log(`${role}: ${created.length} emulator accounts ready`);
}
currentIds.add(await ensureAccount('admin', 1));
console.log('admin: 1 emulator account ready');

// Auth emulator restarts may leave old Firestore profiles behind. Keep them out
// of Crew pickers so a tester cannot assign a wedding to a dead test login.
let staleProfiles = 0;
const profiles = await db.collection('users').get();
for (const profile of profiles.docs) {
  const email = profile.get('email');
  if (typeof email !== 'string' || !email.endsWith('@demo.24m') || currentIds.has(profile.id)) continue;
  await profile.ref.update({ isActive: false });
  staleProfiles++;
}
console.log(`Retired ${staleProfiles} stale emulator profiles`);
