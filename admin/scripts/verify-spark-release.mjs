// Destructive acceptance checks run only against disposable local emulators.
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const projectId = process.env.FIREBASE_PROJECT_ID;
assert(projectId?.startsWith('demo-'), 'A demo Firebase project is required');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
const base = process.env.VERIFY_URL || 'http://localhost:3100';
assert(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { chromium } = require('playwright');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, collection, query, where, getDocs } = require('firebase/firestore');
const app = initializeApp({ projectId });
const auth = getAuth(app), db = getFirestore(app);
const suffix = randomUUID().slice(0, 8);
const ids = ['owner', 'crew', 'customer', 'other'].map(role => `spark-${role}-${suffix}`);
const password = `QA-${randomUUID()}`;
const records = [];
let browser;
const environment = await initializeTestEnvironment({ projectId, firestore: {
  host: '127.0.0.1', port: 8080, rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8'),
} });
async function token(uid) {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${uid}@example.test`, password, returnSecureToken: true }),
  });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result.error));
  return result.idToken;
}
async function save(ref, data) { await ref.set(data); records.push(ref); }
try {
  for (const [index, uid] of ids.entries()) {
    await auth.createUser({ uid, email: `${uid}@example.test`, password });
    await save(db.collection('users').doc(uid), { uid, role: ['admin', 'photographer', 'customer', 'customer'][index], name: index === 1 ? 'Renée Studio Photographer' : 'QA account', email: `${uid}@example.test`, phone: '9999999999', isActive: true });
  }
  const [owner, crew, customer, other] = ids;
  const adminToken = await token(owner), crewToken = await token(crew), otherToken = await token(other);
  const issue = await fetch(`${base}/api/fn/generateCertificate`, { method: 'POST', headers: { Authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ photographerId: crew, issuedOn: '2026-10-15' }) });
  assert.equal(issue.status, 200, await issue.clone().text());
  const issued = await issue.json();
  records.push(db.collection('certificates').doc(issued.certificateId));
  const pdf = await fetch(base + issued.documentPath, { headers: { Authorization: `Bearer ${crewToken}` } });
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get('content-type'), /application\/pdf/);
  const bytes = Buffer.from(await pdf.arrayBuffer());
  assert.equal(bytes.subarray(0, 4).toString(), '%PDF');
  await writeFile('/tmp/24moments-spark-certificate.pdf', bytes);
  assert.equal((await fetch(base + issued.documentPath, { headers: { Authorization: `Bearer ${otherToken}` } })).status, 403);
  const crewDb = environment.authenticatedContext(crew, { role: 'photographer' }).firestore();
  const certificates = await assertSucceeds(getDocs(query(collection(crewDb, 'certificates'), where('photographerId', '==', crew))));
  assert.equal(certificates.size, 1);
  console.log('Certificate issued, listed by crew, downloaded as PDF; another customer denied');
  const bookingRef = db.collection('bookings').doc(`spark-booking-${suffix}`);
  await save(bookingRef, { customerId: customer, assignedPhotographerId: null, status: 'pending', serviceType: 'portrait', paymentStatus: 'paid' });
  const post = async (name, input, bearer = adminToken) => {
    const response = await fetch(`${base}/api/fn/${name}`, { method: 'POST', headers: { Authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: JSON.stringify(input) });
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  };
  const assignment = { bookingId: bookingRef.id, updates: { status: 'confirmed', assignedPhotographerId: crew } };
  await post('updateBooking', assignment);
  const firstNotices = await db.collection('notifications').where('userId', '==', customer).get();
  assert(firstNotices.docs.some(doc => doc.data().data?.type === 'booking_confirmed'));
  await post('updateBooking', assignment);
  assert.equal((await db.collection('notifications').where('userId', '==', customer).get()).size, firstNotices.size);
  const started = await post('updateBooking', { bookingId: bookingRef.id, updates: { status: 'in_progress' } }, crewToken);
  records.push(db.collection('workLogs').doc(started.workLogId));
  const resumed = await post('updateBooking', { bookingId: bookingRef.id, updates: { status: 'in_progress' } }, crewToken);
  assert.equal(started.workLogId, resumed.workLogId);
  await post('updateBooking', { bookingId: bookingRef.id, updates: { status: 'completed' }, workLog: { id: started.workLogId, hoursWorked: 2.5, notes: 'QA completion' } }, crewToken);
  const deliveryRef = db.collection('deliveries').doc(`spark-delivery-${suffix}`);
  await save(deliveryRef, { bookingId: bookingRef.id, released: false, photoUrls: ['https://example.test/synthetic-photo.jpg'] });
  await post('setDeliveryReleased', { deliveryId: deliveryRef.id, released: true });
  assert.equal((await bookingRef.get()).data().deliveryStatus, 'released');
  const releasedNotices = await db.collection('notifications').where('userId', '==', customer).get();
  assert(releasedNotices.docs.some(doc => doc.data().data?.type === 'photos_ready'));
  await post('setDeliveryReleased', { deliveryId: deliveryRef.id, released: true });
  assert.equal((await db.collection('notifications').where('userId', '==', customer).get()).size, releasedNotices.size);
  console.log('Booking acceptance, assignment, crew start/completion and photo release persisted and notified without Functions; retries did not duplicate alerts');
  const noticeRef = db.collection('notifications').doc(`spark-notice-${suffix}`);
  await save(noticeRef, { userId: customer, read: false });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(30000);
  await page.route(/https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com)\//, route => route.abort());
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  assert.equal((await page.goto(`${base}/delete-account`, { waitUntil: 'domcontentloaded', timeout: 90000 })).status(), 200);
  await page.getByLabel('Account email', { exact: true }).fill(`${customer}@example.test`);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Deletion page must fit the phone width');
  await mkdir(path.resolve('output/spark-release'), { recursive: true });
  await page.screenshot({ path: 'output/spark-release/deletion-phone-before.png', fullPage: true, timeout: 15000 });
  await page.getByRole('button', { name: 'Permanently delete my account', exact: true }).click();
  await page.getByRole('heading', { name: 'Your account has been deleted' }).waitFor({ timeout: 60000 }).catch(async error => { await page.screenshot({ path: 'output/spark-release/deletion-phone-failure.png', fullPage: true, timeout: 15000 }); console.error('Deletion UI alerts:', await page.locator('[role=alert], [role=status]').allTextContents()); console.error('Browser errors:', errors); throw error; });
  await page.screenshot({ path: 'output/spark-release/deletion-phone-complete.png', fullPage: true, timeout: 15000 });
  assert.deepEqual(errors, []);
  await assert.rejects(auth.getUser(customer), error => error.code === 'auth/user-not-found');
  const profile = (await db.collection('users').doc(customer).get()).data();
  assert.equal(profile.isActive, false);
  assert.equal(profile.email, undefined);
  assert.equal((await noticeRef.get()).exists, false);
  assert.equal((await bookingRef.get()).exists, true);
  const staleDb = environment.authenticatedContext(customer, { role: 'customer' }).firestore();
  await assertFails(getDoc(doc(staleDb, bookingRef.path)));
  records.push(db.collection('accountDeletions').doc(customer));
  console.log('Customer deleted through the public phone page; Auth/profile/alerts removed; old-token access denied');
} finally {
  if (browser) await browser.close();
  await Promise.all(records.map(ref => ref.delete()));
  await auth.deleteUsers(ids);
  // Certificate issue notifications are scoped to this synthetic crew only.
  for (const uid of ids) {
    const notices = await db.collection('notifications').where('userId', '==', uid).get();
    await Promise.all(notices.docs.map(doc => doc.ref.delete()));
  }
  const jobNotices = await db.collection('notifications').where('data.bookingId', '==', `spark-booking-${suffix}`).get();
  await Promise.all(jobNotices.docs.map(doc => doc.ref.delete()));
  await environment.cleanup();
}
