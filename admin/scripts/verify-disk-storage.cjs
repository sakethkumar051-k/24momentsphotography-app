// Fixture-only storage UI checks. All browser API writes are intercepted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { initializeApp: initializeAdmin, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { initializeApp } = require('firebase/app');
const { getAuth: clientAuth, signInWithCustomToken } = require('firebase/auth');
const { chromium } = require('playwright');
loadEnvConfig(path.resolve(__dirname, '..'));
const base = process.env.VERIFY_URL || 'http://localhost:3100';
const output = path.resolve(__dirname, '../../output/disk-storage-2026-10-29');
(async () => {
  let browser;
  try {
    const admin = initializeAdmin({ credential: cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') }) });
    const users = await getFirestore(admin).collection('users').where('role', '==', 'admin').limit(1).get();
    if (users.empty) throw new Error('No existing admin account available for read-only UI verification.');
    const token = await getAuth(admin).createCustomToken(users.docs[0].id);
    const client = initializeApp({ apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY, authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID });
    const credential = await signInWithCustomToken(clientAuth(client), token);
    const session = await getAuth(admin).createSessionCookie(await credential.user.getIdToken(), { expiresIn: 3600000 });
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addCookies([{ name: 'firebase-token', value: session, url: base, httpOnly: true }]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let posts = [];
    let failNextSave = false;
    let failLoads = false;
    const fixture = {
      disks: [{ id: 'qa-disk', name: 'Archive ' + 'LongDiskName'.repeat(8), driveNumber: 'A01', physicalLocation: 'Studio shelf A · Hyderabad', capacityGb: 100, archived: false }, { id: 'qa-archived', name: 'Retired archive', driveNumber: 'B02', physicalLocation: 'Offsite', capacityGb: 200, archived: true }],
      records: [{ id: 'qa-folder', diskId: 'qa-disk', folderPath: 'Weddings/2026/' + 'VeryLongFolderWithoutSpaces'.repeat(8), sizeGb: 60, bookingId: 'qa-booking', parentType: 'booking', bookingRef: 'Fictional client · Portrait', notes: 'Fixture record only.' }, { id: 'qa-legacy', diskName: 'Archive ' + 'LongDiskName'.repeat(8), driveNumber: 'A01', folderPath: 'Legacy/UnknownGB', bookingId: 'qa-booking' }, { id: 'qa-hidden', diskId: 'qa-archived', folderPath: 'Archive/Retained', sizeGb: 10, parentType: 'weddingEvent', weddingId: 'qa-wedding', weddingEventId: 'qa-event', archived: true }],
      targets: [{ key: 'booking:qa-booking', label: 'Fictional client · Portrait · qa-booking', parentType: 'booking', bookingId: 'qa-booking' }, { key: 'weddingEvent:qa-wedding:qa-event', label: 'Fictional couple · Wedding function · qa-event', parentType: 'weddingEvent', weddingId: 'qa-wedding', weddingEventId: 'qa-event' }],
    };
    await page.route('**/api/**', route => route.request().method() === 'GET' ? route.continue() : route.fulfill({ status: 405, json: { error: 'Fixture verification blocked this write.' } }));
    await page.route('**/api/admin/gear', route => route.fulfill({ json: { assets: [], checkouts: [], crew: [] } }));
    await page.route('**/api/admin/disk-storage', async route => {
      if (route.request().method() === 'GET') return route.fulfill(failLoads ? { status: 500, json: { error: 'Fixture load failure. Please retry.' } } : { json: fixture });
      const payload = route.request().postDataJSON();
      posts.push(payload);
      if (failNextSave) { failNextSave = false; return route.fulfill({ status: 409, json: { error: 'Fixture capacity conflict. Correct the size and retry.' } }); }
      const items = payload.kind === 'disk' ? fixture.disks : fixture.records;
      const index = items.findIndex(item => item.id === payload.data.id);
      if (index >= 0) items[index] = { ...items[index], ...payload.data }; else items.push(payload.data);
      return route.fulfill({ json: { success: true, id: payload.data.id } });
    });
    fs.mkdirSync(output, { recursive: true });
    const checks = [];
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
      await page.goto(base + '/storage', { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'Disks & folders', exact: true }).waitFor();
      await page.getByText('1 legacy folders have unknown GB.', { exact: false }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Page overflow at ${width}`);
      await page.screenshot({ path: path.join(output, `storage-${width}.png`), fullPage: true });
      await page.getByRole('button', { name: 'Add folder', exact: true }).click();
      await page.getByRole('dialog').waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Modal overflow at ${width}`);
      await page.screenshot({ path: path.join(output, `folder-editor-${width}.png`), fullPage: true });
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Add folder', exact: true }).evaluate(element => element === document.activeElement), true, 'Closing editor restores opener focus');
      checks.push(`Storage page and folder editor fit ${width}px`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Add folder', exact: true }).click();
    await page.getByLabel('Registered disk', { exact: true }).selectOption('qa-disk');
    await page.getByLabel('Search project or function', { exact: true }).fill('wedding');
    await page.getByLabel('Linked booking / wedding function', { exact: true }).selectOption('weddingEvent:qa-wedding:qa-event');
    await page.getByLabel('Folder path', { exact: true }).fill('Fixture/NewFunction');
    await page.getByLabel('Recorded data size (GB)', { exact: true }).fill('50');
    failNextSave = true;
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Fixture capacity conflict' }).waitFor();
    assert.equal(await page.getByLabel('Folder path', { exact: true }).inputValue(), 'Fixture/NewFunction');
    assert.equal(await page.getByLabel('Recorded data size (GB)', { exact: true }).inputValue(), '50');
    await page.screenshot({ path: path.join(output, 'folder-error-draft-390.png'), fullPage: true });
    await page.getByLabel('Recorded data size (GB)', { exact: true }).fill('30');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.equal(posts.at(-1).data.id, posts.at(-2).data.id);
    assert.equal(posts.at(-1).data.weddingEventId, 'qa-event');
    checks.push('Failed save preserves draft, retry reuses ID, and wedding function linkage roundtrips');
    await page.getByLabel('Search folders and projects').fill('Fixture/NewFunction');
    await page.getByText('Fixture/NewFunction', { exact: true }).waitFor();
    assert.equal(await page.getByText('Legacy/UnknownGB', { exact: true }).count(), 0);
    await page.getByLabel('Search folders and projects').fill('');
    await page.getByRole('button', { name: 'Edit folder Legacy/UnknownGB', exact: true }).click();
    await page.getByLabel('Recorded data size (GB)', { exact: true }).fill('5');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.equal(posts.at(-1).data.id, 'qa-legacy');
    checks.push('Search filters results; legacy record is edited in place');
    await page.getByLabel('Show archived', { exact: true }).check();
    await page.getByText('Archive/Retained', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Register disk', exact: true }).click();
    await page.getByLabel('Disk name', { exact: true }).fill('Fixture new disk');
    await page.getByLabel('Capacity (GB)', { exact: true }).fill('250.125');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.equal(posts.at(-1).data.capacityGb, 250.125);
    checks.push('Archive visibility and disk registration work');
    await page.getByRole('button', { name: 'Gear & kits', exact: true }).click();
    await page.getByRole('button', { name: 'Disks & folders', exact: true }).click();
    await page.getByRole('heading', { name: 'Disks & folders', exact: true }).waitFor();
    checks.push('Gear & kits tab remains reachable and storage returns');
    failLoads = true;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('alert').filter({ hasText: 'Fixture load failure' }).waitFor();
    failLoads = false;
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await page.getByRole('heading', { name: 'Fixture new disk', exact: true }).waitFor();
    checks.push('Load failure displays Retry and recovers');
    assert.deepEqual(errors, [], 'No uncaught browser errors');
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ checks, interceptedSaves: posts.length, browserErrors: errors, liveDataWrites: 0 }, null, 2));
    console.log(JSON.stringify({ checks, interceptedSaves: posts.length, browserErrors: errors.length, output }, null, 2));
  } finally { await browser?.close(); }
})().then(() => process.exit(0)).catch(error => { console.error(error.message); process.exit(1); });
