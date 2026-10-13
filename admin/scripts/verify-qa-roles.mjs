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
const { getFirestore, connectFirestoreEmulator, doc, getDoc, collection, collectionGroup, query, where, getDocs } = require('firebase/firestore');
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
      await getDocs(query(collection(db, 'notifications'), where('userId', '==', user.uid)));
      if (role === 'customer') {
        const weddings = await getDocs(query(collection(db, 'weddings'), where('customerId', '==', user.uid)));
        if (weddings.empty) throw new Error(`${email}: no seeded wedding to test`);
        await getDocs(query(collection(db, 'bookings'), where('customerId', '==', user.uid)));
      } else if (role !== 'admin') {
        const work = await getDocs(query(collection(db, 'workAssignments'), where('assigneeUid', '==', user.uid)));
        if (work.empty) throw new Error(`${email}: no seeded assignment to test`);
        if (role !== 'editor') {
          const field = { photographer: 'brideSide.photographerIds', videographer: 'brideSide.videographerIds', team_lead: 'brideSide.teamLeadId' }[role];
          const events = await getDocs(query(collectionGroup(db, 'events'), where(field, role === 'team_lead' ? '==' : 'array-contains', user.uid)));
          if (events.empty) throw new Error(`${email}: no seeded function to test`);
          await getDoc(events.docs[0].ref);
        }
      } else {
        await getDocs(collection(db, 'users'));
        await getDocs(collectionGroup(db, 'events'));
      }
      await signOut(auth);
    }
    console.log(`${role}: ${count}/${count} sign-ins, app data, notifications, and permission reads passed`);
  }
} finally {
  await deleteApp(app);
}
