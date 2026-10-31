const test = require('node:test');
const assert = require('node:assert/strict');
const { screenHarness } = require('../../mobile/tests/screen-harness.cjs');
for (const [file, fn] of [
  ['../../admin/app/(dashboard)/bookings/page.tsx','formatRupees'],
  ['../../admin/app/(dashboard)/weddings/page.tsx','formatRupees'],
  ['../../admin/app/(dashboard)/reports/ReportsClient.tsx','formatRupees'],
  ['../../admin/app/(dashboard)/page.tsx','money'],
]) test(`${file} retains exact paise in displayed amounts`, () => {
  const h = screenHarness(file, {}, [fn]);
  assert.equal(h.render(500025, fn), '₹5,000.25');
  assert.equal(h.render(500000, fn), '₹5,000');
});
