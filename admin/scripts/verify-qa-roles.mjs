/** Exercise real client sign-in and Firestore profile reads in the emulators. */
import { createRequire } from 'node:module';
import { assertQaSeedTarget } from '../lib/emulator-target.ts';

assertQaSeedTarget(
  process.env.FIREBASE_PROJECT_ID,
  process.env.FIREBASE_AUTH_EMULATOR_HOST,
  process.env.FIRESTORE_EMULATOR_HOST,
);

const require = createRequire(import.meta.url);
const { initializeApp, deleteApp } = require('firebase/app');
const { getAuth, connectAuthEmulator, signInWithEmailAndPassword, signOut } = require('firebase/auth');
const { getFirestore, connectFirestoreEmulator, doc, getDoc } = require('firebase/firestore');
const app = initializeApp({ apiKey: 'demo-key', projectId: process.env.FIREBASE_PROJECT_ID });
const auth = getAuth(app);
const db = getFirestore(app);
connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
connectFirestoreEmulator(db, '127.0.0.1', 8080);

const password = process.env.QA_SAMPLE_PASSWORD || 'Test1234!';
const groups = [
  ['customer', 'customer'], ['photographer', 'photo'], ['videographer', 'video'],
  ['team_lead', 'lead'], ['editor', 'editor'], ['admin', 'admin'],
];

try {
  for (const [role, prefix] of groups) {
    const count = role === 'admin' ? 1 : 10;
    for (let i = 1; i <= count; i++) {
      const email = `${prefix}${i}@demo.24m`;
      const { user } = await signInWithEmailAndPassword(auth, email, password);
      const profile = await getDoc(doc(db, 'users', user.uid));
      if (!profile.exists() || profile.data().role !== role) {
        throw new Error(`${email}: role profile is missing or unreadable`);
      }
      await signOut(auth);
    }
    console.log(`${role}: ${count}/${count} sign-ins and profile reads passed`);
  }
} finally {
  await deleteApp(app);
}
