// Read-only browser verification. Never saves a real booking or changes real data.
const { loadEnvConfig } = require('@next/env');
const { initializeApp: initializeAdmin, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { initializeApp } = require('firebase/app');
const { getAuth: clientAuth, signInWithCustomToken } = require('firebase/auth');
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
loadEnvConfig(path.resolve(__dirname, '..'));
const base = process.env.VERIFY_URL || 'http://localhost:3100';
const output = path.resolve(__dirname, '../../output/admin-redesign');
(async () => {
  console.log('Preparing read-only admin browser session');
  const admin = initializeAdmin({ credential: cert({ projectId: process.env.FIREBASE_PROJECT_ID, clientEmail: process.env.FIREBASE_CLIENT_EMAIL, privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') }) });
  const users = await getFirestore(admin).collection('users').where('role', '==', 'admin').limit(1).get();
  if (users.empty) throw new Error('No admin account available for read-only verification');
  const uid = users.docs[0].id;
  const token = await getAuth(admin).createCustomToken(uid);
  const client = initializeApp({ apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY, authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID });
  const credential = await signInWithCustomToken(clientAuth(client), token);
  const idToken = await credential.user.getIdToken();
  const session = await getAuth(admin).createSessionCookie(idToken, { expiresIn: 3600000 });
  const browser = await chromium.launch({ headless: true, args: ['--disk-cache-size=1', '--media-cache-size=1'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies([{ name: 'firebase-token', value: session, url: base, httpOnly: true }]);
  const serialized = credential.user.toJSON();
  await context.addInitScript(async ({ user, key, origin }) => {
    if (location.origin !== origin) return;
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
  }, { user: serialized, key: `firebase:authUser:${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}:[DEFAULT]`, origin: new URL(base).origin });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  fs.mkdirSync(output, { recursive: true });
  const results = [];
  if (process.env.VERIFY_ASSIGNMENTS) {
    // Inspect the live read-only wedding workspace at narrow phone widths.
    // Any accidental API mutation is blocked in this verification mode.
    await page.route('**/api/**', route => route.request().method() === 'GET'
      ? route.continue()
      : route.fulfill({ status: 405, contentType: 'application/json', body: '{"error":"Read-only verification"}' }));
    const weddingResponse = await context.request.get(base + '/api/admin/weddings');
    if (!weddingResponse.ok()) throw new Error('Could not load weddings for inspection');
    const weddingList = (await weddingResponse.json()).weddings;
    let weddingId;
    for (const wedding of weddingList.slice(0, 20)) {
      const eventResponse = await context.request.get(base + `/api/admin/wedding-events?weddingId=${encodeURIComponent(wedding.id)}`);
      if (eventResponse.ok() && (await eventResponse.json()).events?.length) { weddingId = wedding.id; break; }
    }
    if (!weddingId) throw new Error('No wedding with a function available for workspace inspection');
    for (const width of [320, 360, 390, 412, 768, 1440]) {
      if (process.env.VERIFY_TEAM_LEADS && width === 390) {
        await page.route('**/api/admin/wedding-events?**', async route => {
          const response = await route.fetch();
          const body = await response.json();
          body.events = body.events.map(event => ({ ...event, brideSide: {
            ...event.brideSide,
            photographerIds: [...(event.brideSide?.photographerIds ?? []), 'qa-inactive-photo'],
            photographerNames: [...(event.brideSide?.photographerNames ?? []), 'QA Inactive Photographer'],
          } }));
          await route.fulfill({ response, json: body });
        });
      }
      await page.setViewportSize({ width, height: 844 });
      await page.goto(base + `/weddings?open=${encodeURIComponent(weddingId)}`, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Events', exact: true }).click();
      await page.getByText('Function timeline', { exact: true }).waitFor();
      await page.waitForTimeout(1500);
      await page.getByText('Function timeline', { exact: true }).scrollIntoViewIfNeeded();
      const dimensions = await page.evaluate(() => ({ viewport: innerWidth, pageWidth: document.documentElement.scrollWidth, mainWidth: document.querySelector('main')?.scrollWidth, mainClient: document.querySelector('main')?.clientWidth }));
      results.push({ width, ...dimensions });
      await page.screenshot({ path: path.join(output, `${width}-function-workspace.png`), fullPage: true, animations: 'disabled' });
      await page.getByRole('button', { name: /Event day/ }).first().click();
      const stagePicker = page.getByRole('combobox', { name: 'Set specific stage' });
      await stagePicker.waitFor();
      const picker = await stagePicker.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return { left: rect.left, right: rect.right, width: rect.width, options: node.options.length };
      });
      if (picker.left < 0 || picker.right > width + 1 || picker.options < 11) throw new Error(`Stage picker is out of frame at ${width}px`);
      results.at(-1).stagePicker = picker;
      await page.screenshot({ path: path.join(output, `${width}-function-event-day.png`), animations: 'disabled' });
      await page.getByRole('button', { name: /Post-production/ }).first().click();
      const assignmentHeading = page.getByText('Assignments', { exact: true }).first();
      await assignmentHeading.waitFor({ timeout: 15000 });
      await assignmentHeading.locator('..').getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByRole('dialog', { name: 'New assignment' }).waitFor();
      await page.waitForFunction(() => {
        const select = document.querySelector('[role="dialog"] select');
        return select && !select.disabled;
      }, undefined, { timeout: 15000 });
      const dialog = await page.getByRole('dialog', { name: 'New assignment' }).evaluate(node => {
        const rect = node.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, scrollHeight: node.scrollHeight, clientHeight: node.clientHeight };
      });
      results.at(-1).dialog = dialog;
      await page.screenshot({ path: path.join(output, `${width}-assignment-editor.png`), animations: 'disabled' });
      await page.getByRole('dialog', { name: 'New assignment' }).getByRole('button', { name: 'Close assignment editor' }).click();
      await page.getByRole('button', { name: /Delivery/ }).first().click();
      await page.getByText('Deliver to the couple').waitFor();
      await page.getByRole('button', { name: 'Add function' }).first().click();
      const editor = page.getByRole('dialog', { name: 'Add function' });
      await editor.waitFor();
      const editorBounds = await editor.evaluate(node => { const rect = node.getBoundingClientRect(); return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }; });
      if (editorBounds.left < -1 || editorBounds.right > width + 1 || editorBounds.top < -1 || editorBounds.bottom > 845) throw new Error(`Function editor is out of frame at ${width}px`);
      results.at(-1).functionEditor = editorBounds;
      await page.screenshot({ path: path.join(output, `${width}-function-editor.png`), animations: 'disabled' });
      await editor.getByRole('button', { name: 'Close function editor' }).click();
      if (process.env.VERIFY_TEAM_LEADS && width === 390) {
        await page.route('**/api/admin/crew', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ members: [
          { uid: 'qa-lead', name: 'QA Team Lead', phone: '9876543210', role: 'team_lead', isActive: true },
          { uid: 'qa-inactive', name: 'Inactive Lead', phone: '9876543211', role: 'team_lead', isActive: false },
          { uid: 'qa-photo', name: 'QA Photographer', phone: '9876543212', role: 'photographer', isActive: true },
          { uid: 'qa-inactive-photo', name: 'QA Inactive Photographer', phone: '9876543213', role: 'photographer', isActive: false },
        ] }) }));
        await page.getByRole('button', { name: /Plan Crew & gear/ }).first().click();
        await page.getByRole('button', { name: 'Assign team' }).first().click();
        const teamDialog = page.locator('div.max-w-lg').filter({ has: page.getByRole('heading', { name: 'Assign Bride Side Team' }) });
        const leadPicker = teamDialog.locator('select').first();
        await page.waitForTimeout(2000);
        const leadOptions = await leadPicker.locator('option').allTextContents();
        results.at(-1).teamLeadOptions = leadOptions;
        await page.screenshot({ path: path.join(output, `${width}-team-picker.png`), animations: 'disabled' });
        if (!leadOptions.some(text => text.includes('QA Team Lead')) || leadOptions.some(text => text.includes('Inactive Lead')))
          throw new Error('Event team picker is not using the active crew roster');
        if (await teamDialog.getByText('No active videographers in Crew.').count() !== 1)
          throw new Error('Empty event role does not explain how to add crew');
        const inactivePhoto = teamDialog.getByRole('button', { name: /QA Inactive Photographer/ });
        if (await inactivePhoto.count() !== 1) throw new Error('Assigned inactive crew member cannot be removed from the event');
        await inactivePhoto.click();
        await leadPicker.selectOption('');
        await teamDialog.getByRole('button', { name: /QA Photographer/ }).click();
        let savedTeam;
        await page.route('**/api/fn/assignTeam', route => {
          savedTeam = route.request().postDataJSON();
          return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
        });
        await teamDialog.getByRole('button', { name: 'Save Team' }).click();
        await page.getByRole('dialog', { name: 'Assign Bride Side Team' }).waitFor({ state: 'hidden' });
        if (savedTeam?.teamLeadId !== null || !savedTeam.photographerIds.includes('qa-photo') || savedTeam.photographerIds.includes('qa-inactive-photo'))
          throw new Error('Event team save did not handle an optional lead and replacement photographer');
      }
      if (process.env.VERIFY_LIVE_CREW && width === 390) {
        const crewResponse = await context.request.get(base + '/api/admin/crew');
        if (!crewResponse.ok()) throw new Error('Crew roster could not load through the admin session');
        const activeLeads = (await crewResponse.json()).members.filter(member => member.role === 'team_lead' && member.isActive !== false);
        await page.getByRole('button', { name: /Plan Crew & gear/ }).first().click();
        await page.getByRole('button', { name: 'Assign team' }).first().click();
        const teamDialog = page.getByRole('dialog', { name: 'Assign Bride Side Team' });
        await teamDialog.getByText(new RegExp(`${activeLeads.length} active`)).waitFor();
        const options = await teamDialog.getByRole('combobox', { name: 'Team lead' }).locator('option').evaluateAll(nodes => nodes.map(node => node.value));
        if (activeLeads.some(member => !options.includes(member.uid))) throw new Error('Live active Crew leads are missing from the event picker');
        results.at(-1).liveActiveLeads = activeLeads.length;
        await page.screenshot({ path: path.join(output, `${width}-team-picker-live.png`), animations: 'disabled' });
        await teamDialog.getByRole('button', { name: 'Close team assignment' }).click();
      }
    }
    fs.writeFileSync(path.join(output, 'assignment-verification.json'), JSON.stringify({ results, errors }, null, 2));
    console.log(JSON.stringify({ results, errors }, null, 2));
    await browser.close();
    process.exit(errors.length || results.some(r => r.pageWidth > r.viewport + 1 || r.mainWidth > r.mainClient + 1 || (r.dialog && (r.dialog.top < -1 || r.dialog.bottom > 845))) ? 1 : 0);
  }
  for (const width of (process.env.VERIFY_ONLY ? [] : [1440, 390])) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    for (const route of ['/', '/bookings', '/weddings', '/new', '/packages', '/schedule', '/customers', '/photographers', '/storage', '/reports', '/settings']) {
      console.log(`Checking ${width}px ${route}`);
      await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(2200);
      const dimensions = await page.evaluate(() => ({ viewport: innerWidth, pageWidth: document.documentElement.scrollWidth, title: document.querySelector('h1')?.textContent, mainWidth: document.querySelector('main')?.scrollWidth, mainClient: document.querySelector('main')?.clientWidth }));
      results.push({ width, route, ...dimensions });
      await page.screenshot({ path: path.join(output, `${width}-${route === '/' ? 'home' : route.slice(1)}.png`), fullPage: true, animations: 'disabled' });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/new', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  await page.getByLabel('Customer’s name', { exact: true }).fill('UI verification only');
  await page.getByLabel('Mobile number', { exact: true }).fill('9876543210');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.screenshot({ path: path.join(output, 'wizard-step2-debug.png'), fullPage: true, animations: 'disabled' });
  await page.getByLabel('Event date', { exact: true }).fill('2026-10-20');
  await page.getByLabel('Venue or address', { exact: true }).fill('UI verification venue');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('heading', { name: 'Everything look right?' }).waitFor();
  await page.screenshot({ path: path.join(output, 'booking-review.png'), fullPage: true, animations: 'disabled' });
  // Save uses a mocked endpoint so verification cannot write to the studio's database.
  let submitted;
  await page.route('**/api/admin/new-job', route => {
    if (route.request().method() === 'POST') { submitted = route.request().postDataJSON(); return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Test save failed. Safe to retry.' }) }); }
    return route.continue();
  });
  await page.getByRole('button', { name: 'Save booking', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Test save failed' }).waitFor();
  if (!submitted?.requestId || submitted.customerName !== 'UI verification only') throw new Error('Wizard submission missing expected values');
  const originalId = submitted.requestId;
  await page.getByRole('button', { name: 'Save booking', exact: true }).click();
  await page.waitForTimeout(300);
  if (submitted.requestId !== originalId) throw new Error('Retry changed request id');
  await page.unroute('**/api/admin/new-job');
  await page.route('**/api/admin/new-job', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'ui-verification', href: '/bookings?open=ui-verification' }) })
    : route.continue());
  await page.getByRole('button', { name: 'Save booking', exact: true }).click();
  await page.waitForURL(url => url.pathname === '/bookings' && url.searchParams.get('open') === 'ui-verification');
  await page.unroute('**/api/admin/new-job');
  await page.goto(base + '/new?kind=wedding', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  await page.getByLabel('Customer’s name', { exact: true }).fill('Wedding verification only');
  await page.getByLabel('Mobile number', { exact: true }).fill('9876543210');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByLabel('Bride’s name', { exact: true }).fill('Test Bride');
  await page.getByLabel('Groom’s name', { exact: true }).fill('Test Groom');
  await page.getByLabel('Wedding date', { exact: true }).fill('2026-10-20');
  await page.getByLabel('Venue or address', { exact: true }).fill('Wedding verification venue');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Save wedding', exact: true }).waitFor();
  await page.screenshot({ path: path.join(output, 'wedding-review.png'), fullPage: true, animations: 'disabled' });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: /Need a little help/ }).click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  if (await page.getByRole('dialog').count()) throw new Error('Help did not close with Escape');
  for (const route of ['/bookings', '/weddings']) {
    await page.goto(base + route, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);
    const first = page.getByRole('button', { name: route === '/bookings' ? /Open booking for/ : /Open wedding for/ }).first();
    if (await first.count()) {
      await first.click();
      await page.waitForTimeout(2200);
      await page.screenshot({ path: path.join(output, `1440-${route.slice(1)}-detail.png`), fullPage: true, animations: 'disabled' });
      await page.setViewportSize({ width: 390, height: 844 });
      results.push({ width: 390, route: route + '-detail', ...await page.evaluate(() => ({ workspaceColumns: [...document.querySelectorAll('.studio-workspace-grid')].map(grid => getComputedStyle(grid).gridTemplateColumns), viewport: innerWidth, pageWidth: document.documentElement.scrollWidth, mainWidth: document.querySelector('main')?.scrollWidth, mainClient: document.querySelector('main')?.clientWidth })) });
      await page.screenshot({ path: path.join(output, `390-${route.slice(1)}-detail.png`), fullPage: true, animations: 'disabled' });
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
  }
  const publicContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const login = await publicContext.newPage();
  await login.goto(base + '/login', { waitUntil: 'domcontentloaded' });
  await login.waitForTimeout(1500);
  await login.screenshot({ path: path.join(output, '1440-login.png'), fullPage: true, animations: 'disabled' });
  await login.setViewportSize({ width: 390, height: 844 });
  await login.screenshot({ path: path.join(output, '390-login.png'), fullPage: true, animations: 'disabled' });
  const unauthorized = await publicContext.request.post(base + '/api/admin/new-job', { data: {} });
  if (unauthorized.status() !== 401) throw new Error('Unauthenticated write was not rejected');
  const overflow = results.filter(result => result.pageWidth > result.viewport + 1 || result.mainWidth > result.mainClient + 1 || result.workspaceColumns?.some(columns => columns.split(' ').length !== 1));
  fs.writeFileSync(path.join(output, 'verification.json'), JSON.stringify({ results, errors, overflow, wizardReview: true, weddingReview: true, successNavigates: true, retryIdStable: true, unauthorizedWriteRejected: true }, null, 2));
  console.log(JSON.stringify({ results, errors, overflow, wizardReview: true, weddingReview: true, successNavigates: true, retryIdStable: true, unauthorizedWriteRejected: true }, null, 2));
  await browser.close();
  process.exit(errors.length || overflow.length ? 1 : 0);
})().catch(error => { console.error(error.message); process.exit(1); });
