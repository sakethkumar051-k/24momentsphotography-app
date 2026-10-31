const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { qaBrowserSession } = require('./qa-browser-session.cjs');
const { installFlowFixtures } = require('./flow-audit-fixtures.cjs');
const base = process.env.VERIFY_URL || 'http://localhost:3110';
const output = path.resolve(__dirname, '../../output/flow-audit-2026-10-29');
const failure = 'Fixture save failure. Your changes are safe to retry.';
(async () => {
  const { browser, context, page } = await qaBrowserSession(base);
  const results = [], errors = [];
  try {
    fs.mkdirSync(output, { recursive: true });
    const { writes } = await installFlowFixtures(context);
    await context.route('**/api/fn/**', route => { writes.push({ path: new URL(route.request().url()).pathname, data: route.request().postDataJSON() }); return route.fulfill({ status: 409, json: { error: failure } }); });
    page.on('pageerror', error => errors.push(error.message));
    const checked = label => { results.push(label); console.log('PASS ' + label); };
    const errorVisible = () => page.getByText(failure, { exact: true }).first().waitFor();
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto(base + '/storage');
    await page.getByRole('button', { name: 'Gear & kits', exact: true }).click();
    await page.getByRole('button', { name: 'Add asset', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: 'Add gear asset', exact: true });
    await dialog.getByLabel('Name', { exact: false }).first().fill('Sony FX3 cinema camera');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await errorVisible();
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await page.waitForTimeout(200);
    const creates = writes.filter(row => row.data.action === 'createAsset');
    assert.equal(creates.length, 2); assert.equal(creates[0].data.requestId, creates[1].data.requestId);
    assert.equal(await dialog.getByLabel('Name', { exact: false }).first().inputValue(), 'Sony FX3 cinema camera');
    checked('Equipment creation preserves the draft and stable retry reference after failure');
    await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Check out', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Check out · Canon EOS R6 Mark II', exact: true });
    await dialog.getByRole('button', { name: 'Wedding event', exact: true }).click();
    await dialog.getByLabel('Wedding', { exact: true }).selectOption('qa-wedding');
    await dialog.getByLabel('Function', { exact: true }).selectOption('qa-function');
    await dialog.getByLabel('Condition out', { exact: true }).fill('Checked lens and batteries');
    await dialog.getByRole('button', { name: 'Check out', exact: true }).click();
    await errorVisible();
    const checkout = writes.find(row => row.data.action === 'checkout').data;
    assert.equal(checkout.weddingId, 'qa-wedding'); assert.equal(checkout.eventId, 'qa-function');
    assert.equal(await dialog.getByLabel('Condition out').inputValue(), 'Checked lens and batteries');
    checked('Equipment checkout chooses a named wedding/function and preserves failed submission');
    await page.keyboard.press('Escape');

    await page.goto(base + '/photographers');
    await page.getByRole('button', { name: 'Edit Ravi Kumar', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Edit team member', exact: true });
    await dialog.getByLabel('Name', { exact: true }).fill('Ravi Kumar Srinivasan');
    await dialog.getByRole('button', { name: 'Save changes', exact: true }).click();
    await dialog.getByRole('alert').waitFor();
    assert.equal(await dialog.getByLabel('Name', { exact: true }).inputValue(), 'Ravi Kumar Srinivasan');
    checked('Team edit errors remain inside the editor without losing changes');
    await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'hidden' });

    await page.goto(base + '/operations');
    await page.getByLabel('Project', { exact: true }).selectOption('wedding:qa-wedding');
    await page.getByLabel('Description', { exact: true }).fill('Function coverage');
    await page.getByLabel('Agreed amount (₹)', { exact: true }).fill('500.25');
    await page.getByLabel('Freelancer name', { exact: true }).fill('Ravi Kumar');
    await page.getByRole('button', { name: 'Save agreed cost', exact: true }).click(); await errorVisible();
    await page.getByRole('button', { name: 'Save agreed cost', exact: true }).click(); await page.waitForTimeout(200);
    const costs = writes.filter(row => row.data.action === 'create');
    assert.equal(costs.length, 2); assert.equal(costs[0].data.cost.id, costs[1].data.cost.id); assert.equal(costs[0].data.cost.amountPaise, 50025);
    checked('Freelancer cost keeps exact paise and one reference across retries');
    await page.getByRole('button', { name: 'Attendance & leave', exact: true }).click();
    await page.getByRole('button', { name: 'Approve', exact: true }).click(); await errorVisible();
    assert.equal(writes.at(-1).data.status, 'approved');
    checked('Leave approval reports a failed save and sends the selected decision');

    await page.goto(base + '/settings');
    const save = page.getByRole('button', { name: 'Save changes', exact: true });
    await page.getByLabel('Studio name', { exact: true }).fill('QA Studio');
    await page.getByLabel('Phone number customers call', { exact: true }).fill('');
    await page.getByLabel('WhatsApp number', { exact: true }).fill('');
    await page.getByLabel('Default advance percentage', { exact: true }).fill('0');
    const before = writes.length;
    await save.click(); await page.getByRole('alert').filter({ hasText: 'Enter an advance percentage from 5 to 80.' }).waitFor();
    assert.equal(writes.length, before);
    await page.getByLabel('Default advance percentage', { exact: true }).fill('30');
    await page.getByLabel('UPI ID (optional)', { exact: true }).fill('studio@bank');
    await save.click(); await errorVisible();
    assert.equal(writes.at(-1).data.upiId, 'studio@bank');
    assert.equal(await page.getByLabel('UPI ID (optional)', { exact: true }).inputValue(), 'studio@bank');
    checked('Settings reject invalid advances locally and retain plain UPI text after a save error');

    await page.goto(base + '/reports');
    for (const name of ['Download jobs', 'Download balances']) {
      const downloading = page.waitForEvent('download');
      await page.getByRole('button', { name, exact: true }).click();
      const download = await downloading;
      await download.saveAs(path.join(output, download.suggestedFilename()));
      checked(name + ' produces a CSV artifact');
    }
    await page.goto(base + '/schedule');
    await page.getByRole('button', { name: 'Next month', exact: true }).click();
    await page.getByRole('button', { name: 'Previous month', exact: true }).click();
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    checked('Calendar previous/next/today controls complete without runtime errors');
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(output, 'web-form-results.json'), JSON.stringify({ results, errors, interceptedWrites: writes.length }, null, 2));
    console.log(JSON.stringify({ actions: results.length, errors, interceptedWrites: writes.length }));
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
