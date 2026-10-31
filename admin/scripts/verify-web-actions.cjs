// Functional UI fixture checks. All writes are intercepted; no live studio data is changed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { qaBrowserSession } = require('./qa-browser-session.cjs');
const { installFlowFixtures } = require('./flow-audit-fixtures.cjs');
const base = process.env.VERIFY_URL || 'http://localhost:3110';
const output = path.resolve(__dirname, '../../output/flow-audit-2026-10-29');
(async () => {
  const { browser, context, page } = await qaBrowserSession(base);
  try {
    fs.mkdirSync(output, { recursive: true });
    const { writes } = await installFlowFixtures(context);
    const errors = [], results = [], controls = [];
    page.on('pageerror', e => errors.push({ url: page.url().replace(base, ''), error: e.message }));
    page.on('dialog', dialog => dialog.dismiss());
    const routes = ['/', '/bookings', '/weddings', '/new', '/schedule', '/customers', '/photographers', '/storage', '/operations', '/reports', '/settings'];
    async function check(label) {
      const dimensions = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, main: document.querySelector('.studio-main')?.scrollWidth, client: document.querySelector('.studio-main')?.clientWidth }));
      const row = { label, ...dimensions, pass: dimensions.scroll <= dimensions.width + 1 && (!dimensions.main || dimensions.main <= dimensions.client + 1) };
      results.push(row);
      await page.screenshot({ path: path.join(output, `${dimensions.width}-${label.replace(/[^a-z0-9]+/gi, '-')}.png`), fullPage: true });
    }
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      for (const route of routes) {
        await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.locator('.studio-topbar h1').waitFor();
        await page.waitForTimeout(500);
        await check(route === '/' ? 'home' : route.slice(1));
        if (width === 1440) controls.push({ route, buttons: await page.locator('.studio-page button').evaluateAll(nodes => nodes.map(node => ({ label: node.getAttribute('aria-label') || node.innerText.trim() || node.title || '[unlabelled]', disabled: node.disabled }))), links: await page.locator('.studio-page a').evaluateAll(nodes => nodes.map(node => ({ text: node.textContent.trim(), href: node.getAttribute('href') }))) });
      }
      for (const kind of ['bookings', 'weddings']) {
        await page.goto(base + `/${kind}?open=qa-${kind === 'bookings' ? 'booking' : 'wedding'}`, { waitUntil: 'domcontentloaded' });
        await page.locator('.studio-detail-tabs').waitFor();
        const tabs = await page.locator('.studio-detail-tabs button').allTextContents();
        for (const tab of tabs) {
          const button = page.locator('.studio-detail-tabs').getByRole('button', { name: tab, exact: true });
          await button.first().click();
          await page.waitForTimeout(300);
          await check(`${kind}-${tab}`);
          if (width === 1440) controls.push({ route: `${kind}/${tab}`, buttons: await page.locator('.studio-workspace-grid button').evaluateAll(nodes => nodes.map(node => ({ label: node.getAttribute('aria-label') || node.innerText.trim() || node.title || '[unlabelled]', disabled: node.disabled }))) });
        }
      }
    }
    fs.writeFileSync(path.join(output, 'web-action-results.json'), JSON.stringify({ results, controls, errors, interceptedWrites: writes.length }, null, 2));
    console.log(JSON.stringify({ checks: results.length, failed: results.filter(row => !row.pass), errors, controlStates: controls.length, interceptedWrites: writes.length }, null, 2));
    assert.deepEqual(errors, []);
    assert.ok(results.every(row => row.pass), 'Responsive overflow found.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
