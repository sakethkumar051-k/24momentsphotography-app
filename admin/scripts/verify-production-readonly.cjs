// Authenticated GET probes only; never creates or mutates studio records.
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const assert = require('node:assert/strict');
loadEnvConfig(path.resolve(__dirname, '..'));
const base = process.env.VERIFY_URL || 'https://admin.team24momentsphotography.in';
assert.equal(new URL(base).hostname, 'admin.team24momentsphotography.in');
(async () => {
  const app = initializeApp({ credential: cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') }) });
  const users = await getFirestore(app).collection('users').where('role', '==', 'admin').limit(1).get();
  assert(!users.empty);
  const token = await getAuth(app).createCustomToken(users.docs[0].id);
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, returnSecureToken: true }), signal: AbortSignal.timeout(20000) });
  const authResult = await response.json();
  assert.equal(response.status, 200, 'Read-only administrator sign-in: ' + (authResult.error?.message || response.status));
  const { idToken } = authResult;
  const session = await getAuth(app).createSessionCookie(idToken, { expiresIn: 3600000 });
  const results = [];
  for (const route of ['/privacy', '/terms', '/delete-account', '/api/admin/dashboard-snapshot', '/api/admin/finance-snapshot', '/api/admin/schedule', '/api/admin/new-job', '/api/admin/notification-retries', '/api/admin/bookings', '/api/admin/weddings', '/api/admin/customers', '/api/admin/crew', '/api/admin/gear', '/api/admin/disk-storage', '/api/admin/studio-operations', '/api/admin/work-assignments?parentType=booking&bookingId=read-only-probe', '/api/admin/account-deletions']) {
    const read = () => fetch(base + route, { headers: { Cookie: `firebase-token=${session}` }, signal: AbortSignal.timeout(30000) });
    const res = await read().catch(() => read()).catch(error => { throw new Error(route + ': ' + error.name); });
    console.log('GET ' + route + ': ' + res.status);
    results.push({ route, status: res.status });
    await res.arrayBuffer();
    assert.equal(res.status, 200, route);
  }
  const denied = await fetch(base + '/api/admin/gear', { signal: AbortSignal.timeout(20000) });
  assert.equal(denied.status, 401);
  console.log(JSON.stringify({ results, unauthenticatedGear: denied.status, studioRecordWrites: 0 }, null, 2));
})().catch(error => { console.error(error.name + ': ' + error.message); process.exitCode = 1; });
