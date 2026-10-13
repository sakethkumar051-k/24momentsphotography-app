const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function route(admin = true) {
  const calls = [];
  const mod = { exports: {} };
  const imports = {
    'next/server': { NextResponse: { json: (data, options = {}) => ({ data, status: options.status || 200 }) } },
    '@/lib/auth': { verifyAdmin: async () => admin ? { uid: 'owner' } : null },
    '@/lib/customer-data': { loadCustomers: async () => { calls.push('customers'); return [{ uid: 'customer1', name: 'Seed customer', totalBookings: 2, totalPaid: 5000 }]; }, loadCustomerBookings: async id => { calls.push(id); return [{ id: 'booking1', customerId: id }]; } },
  };
  const output = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../app/api/admin/customers/route.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function('require', 'module', 'exports', output)(name => imports[name] || require(name), mod, mod.exports);
  return { get: query => mod.exports.GET({ url: 'https://studio.test/api/admin/customers' + (query || '') }), calls };
}
test('customers and customer history require a verified owner session', async () => {
  const h = route(false);
  assert.equal((await h.get()).status, 401);
  assert.equal((await h.get('?customerId=customer1')).status, 401);
  assert.deepEqual(h.calls, []);
});
test('owner session loads customers without a browser Firebase login', async () => {
  const h = route();
  assert.equal((await h.get()).data.customers[0].name, 'Seed customer');
  assert.equal((await h.get('?customerId=customer1')).data.bookings[0].customerId, 'customer1');
});
test('invalid customer IDs cannot reach the data query', async () => {
  const h = route();
  assert.equal((await h.get('?customerId=../users')).status, 400);
  assert.deepEqual(h.calls, []);
});
