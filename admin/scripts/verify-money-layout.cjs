const assert = require('node:assert/strict');
const { qaBrowserSession } = require('./qa-browser-session.cjs');
const { installFlowFixtures } = require('./flow-audit-fixtures.cjs');
const base = process.env.VERIFY_URL || 'http://localhost:3110';
(async () => {
  const { browser, context, page } = await qaBrowserSession(base);
  try {
    await installFlowFixtures(context);
    await context.route('**/api/admin/installments', route => route.fulfill({ json: { installments: [{ id: 'qa-paid-part', bookingId: 'qa-booking', installmentNumber: 1, status: 'paid', amount: 30000 }] } }));
    const results = [];
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const kind of ['booking', 'wedding']) {
        await page.goto(`${base}/${kind}s?open=qa-${kind}`);
        await page.locator('.studio-detail-tabs').getByRole('button', { name: 'Payments', exact: true }).click();
        await page.getByText('Contract value', { exact: true }).waitFor();
        if (kind === 'booking') {
          await page.getByText('50% of contract', { exact: true }).waitFor();
          assert.equal(await page.locator('.studio-detail-hero').getByText('50%', { exact: true }).count(), 1, 'Booking headline must include paid installments just like the payment summary.');
        }
        const clipped = await page.evaluate(() => {
          const failures = [];
          const walker = document.createTreeWalker(document.querySelector('.studio-page'), NodeFilter.SHOW_TEXT);
          let text;
          while ((text = walker.nextNode())) {
            if (!/^₹[\d,]+(?:\.\d+)?$/.test(text.textContent.trim())) continue;
            const range = document.createRange(); range.selectNodeContents(text);
            const rect = range.getBoundingClientRect();
            if (!rect.width) continue;
            let ancestor = text.parentElement;
            while (ancestor) {
              const style = getComputedStyle(ancestor), bounds = ancestor.getBoundingClientRect();
              if (['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowX) && (rect.left < bounds.left - 1 || rect.right > bounds.right + 1)) { failures.push({ amount: text.textContent.trim(), left: rect.left, right: rect.right, clipLeft: bounds.left, clipRight: bounds.right }); break; }
              ancestor = ancestor.parentElement;
            }
          }
          return failures;
        });
        results.push({ width, kind, clipped });
        if (kind === 'booking') {
          await page.locator('.studio-detail-tabs').getByRole('button', { name: 'Photos & delivery', exact: true }).click();
          await page.locator('.studio-production-row').first().waitFor();
          const deliveryClips = await page.evaluate(() => {
            const failures = [];
            for (const container of document.querySelectorAll('.studio-delivery-stats, .studio-production-row')) {
              const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
              let node;
              while ((node = walker.nextNode())) {
                if (!node.textContent.trim()) continue;
                const range = document.createRange(); range.selectNodeContents(node);
                for (const rect of range.getClientRects()) {
                  if (!rect.width) continue;
                  const bounds = container.getBoundingClientRect();
                  if (rect.left < bounds.left - 1 || rect.right > bounds.right + 1) failures.push(node.textContent.trim());
                }
              }
            }
            return failures;
          });
          results.push({ width, kind: 'booking-delivery', clipped: deliveryClips });
        }
      }
    }
    console.log(JSON.stringify(results, null, 2));
    assert.ok(results.every(row => row.clipped.length === 0), 'Currency is clipped inside a card, even though the page itself does not overflow.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
