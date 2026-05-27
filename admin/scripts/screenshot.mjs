// @ts-check
/* eslint-disable no-console */
/**
 * Auto-screenshot every admin screen for design handoff.
 *
 * Usage from /admin:
 *   ADMIN_EMAIL=naveen@24moments.com ADMIN_PASSWORD=… node scripts/screenshot.mjs
 *
 * Optional env:
 *   BASE_URL    (default http://localhost:3000)
 *   OUT_DIR     (default ../design-handoff/admin)
 *   VIEWPORT    (default 1440x900; use 390x844 for "iphone")
 *
 * The script assumes `npm run dev` is already running. It logs in once,
 * walks every route, opens detail drawers where they exist, and saves PNGs.
 * Each shot is full-page so the design tooling can see scrolled-down state.
 */
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const baseUrl = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
const outRoot =
  process.env.OUT_DIR ??
  path.resolve(__dirname, '../../design-handoff/admin');

if (!email || !password) {
  console.error('Set ADMIN_EMAIL + ADMIN_PASSWORD env vars first.');
  process.exit(1);
}

const viewportEnv = process.env.VIEWPORT ?? '1440x900';
const [vw, vh] = viewportEnv.toLowerCase() === 'iphone'
  ? [390, 844]
  : viewportEnv.split('x').map((s) => parseInt(s, 10));

const screens = [
  { name: '00-login', path: '/login', skipLogin: true },
  { name: '01-dashboard', path: '/' },
  { name: '02-bookings-list', path: '/bookings' },
  {
    name: '03-bookings-detail-drawer',
    path: '/bookings',
    afterLoad: async (page) => openFirstRow(page),
  },
  { name: '04-weddings-list', path: '/weddings' },
  {
    name: '05-weddings-detail-overview',
    path: '/weddings',
    afterLoad: async (page) => openFirstRow(page),
  },
  {
    name: '06-weddings-detail-events',
    path: '/weddings',
    afterLoad: async (page) => {
      await openFirstRow(page);
      await clickTab(page, 'Events');
    },
  },
  {
    name: '07-weddings-detail-quotation',
    path: '/weddings',
    afterLoad: async (page) => {
      await openFirstRow(page);
      await clickTab(page, 'Quotation');
    },
  },
  {
    name: '08-weddings-detail-payments',
    path: '/weddings',
    afterLoad: async (page) => {
      await openFirstRow(page);
      await clickTab(page, 'Payments');
    },
  },
  {
    name: '09-weddings-detail-chat',
    path: '/weddings',
    afterLoad: async (page) => {
      await openFirstRow(page);
      await clickTab(page, 'Chat');
    },
  },
  { name: '10-customers', path: '/customers' },
  { name: '11-team', path: '/photographers' },
  { name: '12-storage', path: '/storage' },
  { name: '13-reports', path: '/reports' },
];

async function openFirstRow(page) {
  // Each list page renders a <table> whose first <tbody> row is the
  // first record. Click it to open the slide-over.
  const firstRow = page.locator('tbody tr').first();
  if (await firstRow.count()) {
    await firstRow.click({ trial: false }).catch(() => {});
    await page.waitForTimeout(700);
  }
}

async function clickTab(page, label) {
  // Drawer tabs render as <button> with the literal text.
  const tab = page.getByRole('button', { name: label, exact: true }).first();
  if (await tab.count()) {
    await tab.click().catch(() => {});
    await page.waitForTimeout(500);
  }
}

(async () => {
  await fs.mkdir(outRoot, { recursive: true });
  console.log(`→ writing to ${outRoot}`);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: vw, height: vh },
    deviceScaleFactor: 2,
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();

  // Login once.
  console.log('→ login');
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', password);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith('/login'), {
      timeout: 15000,
    }),
    page.click('button[type="submit"]'),
  ]).catch(async (err) => {
    console.error('login failed:', err);
    await page.screenshot({ path: path.join(outRoot, 'login-error.png') });
    process.exit(2);
  });
  await page.waitForTimeout(1000);

  for (const s of screens) {
    const file = path.join(outRoot, `${s.name}.png`);
    try {
      console.log(`→ ${s.name} (${s.path})`);
      await page.goto(`${baseUrl}${s.path}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      if (s.afterLoad) await s.afterLoad(page);
      await page.screenshot({ path: file, fullPage: true });
    } catch (err) {
      console.warn(`  ⚠ ${s.name} failed: ${err.message}`);
    }
  }

  // Public PayU result variants (no auth needed) — useful design references.
  const publicShots = [
    {
      name: 'pay-payu-result-success',
      path: '/payu/result?ok=1&txnid=payu_demo&kind=wedding_advance&id=demo',
    },
    {
      name: 'pay-payu-result-failure',
      path: '/payu/result?ok=0&reason=Card%20declined&txnid=payu_demo',
    },
  ];
  for (const s of publicShots) {
    const out = path.resolve(outRoot, '../web-pay', `${s.name}.png`);
    await fs.mkdir(path.dirname(out), { recursive: true });
    try {
      console.log(`→ public ${s.name}`);
      await page.goto(`${baseUrl}${s.path}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      await page.screenshot({ path: out, fullPage: true });
    } catch (err) {
      console.warn(`  ⚠ ${s.name} failed: ${err.message}`);
    }
  }

  await browser.close();
  console.log('✓ done');
})();
