import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

if (process.env.GCLOUD_PROJECT !== 'demo-24moments-qa' || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' || process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099') throw new Error('This test requires the disposable local QA emulators.');
const mobileRequire = createRequire(new URL('../../mobile/package.json', import.meta.url));
const ts = mobileRequire('typescript');
const { initializeApp, deleteApp } = mobileRequire('firebase/app');
const { getAuth, connectAuthEmulator, signInWithEmailAndPassword } = mobileRequire('firebase/auth');
const { getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, getDocs, query, collection, where, deleteDoc, terminate } = mobileRequire('firebase/firestore');
const source = fs.readFileSync(new URL('../../mobile/lib/gear.ts', import.meta.url), 'utf8');
const module = { exports: {} };
new Function('require', 'module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mobileRequire, module, module.exports);
const { checkOutGear, returnGear } = module.exports;
const app = initializeApp({ projectId: 'demo-24moments-qa', apiKey: 'qa-key' }, 'gear-qa');
const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
const id = `qa-gear-test-${Date.now()}`;
try {
  const { user } = await signInWithEmailAndPassword(auth, 'admin1@demo.24m', 'Test1234!');
  await setDoc(doc(db, 'gearAssets', id), { name: 'QA camera', kind: 'camera', status: 'in_studio' });
  const attempts = await Promise.allSettled([1, 2].map(() => checkOutGear(db, id, { checkedOutByUid: user.uid, checkedOutByName: 'QA owner', notes: 'QA booking' })));
  assert.equal(attempts.filter(x => x.status === 'fulfilled').length, 1, 'Concurrent taps must create only one checkout');
  const asset = (await getDoc(doc(db, 'gearAssets', id))).data();
  assert.equal(asset.status, 'checked_out');
  const checkoutRef = doc(db, 'gearCheckouts', asset.activeCheckoutId);
  assert.equal((await getDoc(checkoutRef)).data().status, 'out');
  await returnGear(db, id, user.uid);
  assert.equal((await getDoc(doc(db, 'gearAssets', id))).data().status, 'in_studio');
  assert.equal((await getDoc(checkoutRef)).data().status, 'returned');
  assert.equal((await getDoc(checkoutRef)).data().returnedByUid, user.uid);
  await returnGear(db, id, user.uid);
  await setDoc(doc(db, 'gearAssets', id), { name: 'QA legacy camera', kind: 'camera', status: 'checked_out' });
  const legacyRef = doc(db, 'gearCheckouts', `${id}-legacy`);
  await setDoc(legacyRef, { assetId: id, status: 'out' });
  await returnGear(db, id, user.uid);
  assert.equal((await getDoc(legacyRef)).data().status, 'returned', 'Legacy checkout records must also close');
  await setDoc(doc(db, 'gearAssets', id), { name: 'QA inconsistent camera', kind: 'camera', status: 'checked_out' });
  await assert.rejects(() => returnGear(db, id, user.uid), /No open checkout/);
  assert.equal((await getDoc(doc(db, 'gearAssets', id))).data().status, 'checked_out', 'A failed return must leave the asset unchanged');
  console.log('PASS: concurrent checkout, atomic return ledger and repeat return');
} finally {
  const rows = await getDocs(query(collection(db, 'gearCheckouts'), where('assetId', '==', id)));
  await Promise.all(rows.docs.map(d => deleteDoc(d.ref)));
  await deleteDoc(doc(db, 'gearAssets', id));
  await terminate(db); await deleteApp(app);
}
