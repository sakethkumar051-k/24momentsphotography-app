/**
 * Promote an existing Firebase Auth user to admin.
 * Sets the Auth custom claim and upserts users/{uid}.
 *
 * Usage (from repo root):
 *   node --env-file=admin/.env.local admin/scripts/promote-admin.mjs user@studio.com
 *   node --env-file=admin/.env.local admin/scripts/promote-admin.mjs <uid>
 *
 * The person must sign out and sign back in so the ID token picks up the claim.
 */
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq < 0) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}
loadEnvFile(resolve(root, 'admin/.env.local'));

const ident = process.argv[2];
if (!ident) {
  console.error(
    'Usage: node --env-file=admin/.env.local admin/scripts/promote-admin.mjs <email-or-uid>',
  );
  process.exit(1);
}

const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID;
const CLIENT_EMAIL = process.env.FIREBASE_CLIENT_EMAIL;
const PRIVATE_KEY = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

if (!PROJECT_ID || !CLIENT_EMAIL || !PRIVATE_KEY) {
  console.error('Missing FIREBASE_* credentials in admin/.env.local');
  process.exit(1);
}

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: PROJECT_ID,
      clientEmail: CLIENT_EMAIL,
      privateKey: PRIVATE_KEY,
    }),
  });
}

const auth = getAuth();
const db = getFirestore();


const looksLikeEmail = ident.includes('@');
const user = looksLikeEmail
  ? await auth.getUserByEmail(ident)
  : await auth.getUser(ident);

const uid = user.uid;
const existingClaims = user.customClaims ?? {};
await auth.setCustomUserClaims(uid, { ...existingClaims, role: 'admin' });

const ref = db.collection('users').doc(uid);
const snap = await ref.get();
const profile = {
  uid,
  role: 'admin',
  name: user.displayName || (user.email ? user.email.split('@')[0] : 'Admin'),
  email: user.email ?? '',
  phone: user.phoneNumber ?? '',
  fcmToken: null,
  isActive: true,
  profilePhotoUrl: user.photoURL ?? null,
  updatedAt: FieldValue.serverTimestamp(),
};
if (!snap.exists) {
  await ref.set({ ...profile, createdAt: FieldValue.serverTimestamp() });
} else {
  await ref.update({
    role: 'admin',
    isActive: true,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

console.log(`Promoted ${user.email || uid} (${uid}) to admin.`);
console.log('They must sign out and sign back in before opening the admin site.');
