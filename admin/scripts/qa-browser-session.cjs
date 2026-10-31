// Read-only authentication for local UI checks. Never logs credentials or writes studio records.
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { initializeApp: initializeAdmin, cert, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { initializeApp } = require('firebase/app');
const { getAuth: clientAuth, signInWithCustomToken } = require('firebase/auth');
const { chromium } = require('playwright');

async function qaBrowserSession(base) {
  if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base)) throw new Error('UI mutation fixtures must target localhost.');
  loadEnvConfig(path.resolve(__dirname, '..'));
  const app = getApps()[0] || initializeAdmin({ credential: cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') }) });
  const users = await getFirestore(app).collection('users').where('role', '==', 'admin').limit(1).get();
  if (users.empty) throw new Error('No existing admin available for read-only authentication.');
  const token = await getAuth(app).createCustomToken(users.docs[0].id);
  const client = initializeApp({ apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY, authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID }, 'flow-qa');
  const credential = await signInWithCustomToken(clientAuth(client), token);
  const session = await getAuth(app).createSessionCookie(await credential.user.getIdToken(), { expiresIn: 3600000 });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  await context.addCookies([{ name: 'firebase-token', value: session, url: base, httpOnly: true }]);
  await context.addInitScript(async ({ user, key, origin }) => {
    if (location.origin !== origin) return;
    // Synchronous fallback avoids an IndexedDB initialization race on a fresh
    // browser profile. Firebase migrates this into its selected persistence.
    localStorage.setItem(key, JSON.stringify(user));
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('firebaseLocalStorageDb', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' });
      request.onerror = reject;
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('firebaseLocalStorage', 'readwrite');
        tx.objectStore('firebaseLocalStorage').put({ fbase_key: key, value: user });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = reject;
      };
    });
  }, { user: { ...credential.user.toJSON(), appName: '[DEFAULT]' }, key: `firebase:authUser:${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}:[DEFAULT]`, origin: new URL(base).origin });
  // Reject every direct Firestore mutation. Read/listen channels are permitted.
  await context.route(/firestore\.googleapis\.com\/.*(?:Write\/channel|:commit|:batchWrite)/, route => route.abort('blockedbyclient'));
  await context.route('**/api/**', route => route.request().method() === 'GET' ? route.continue() : route.fulfill({ status: 405, json: { error: 'Blocked by isolated UI verification.' } }));
  return { browser, context, page: await context.newPage() };
}
module.exports = { qaBrowserSession };
