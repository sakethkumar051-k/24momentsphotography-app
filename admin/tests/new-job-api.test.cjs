const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function compile(file, imports) {
  const output = ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const result = { exports: {} };
  new Function('require', 'module', 'exports', output)(name => imports[name] || require(name), result, result.exports);
  return result.exports;
}
const jobModule = compile('../lib/new-job.ts', {});
const originModule = compile('../lib/request-origin.ts', {});
const payload = { requestId: '8d0d7f16-7a9a-4b53-95db-a5bf09e6ed31', kind: 'booking', customerId: 'customer1', customerName: 'Ignored client name', customerPhone: '9876543210', serviceType: 'portrait', date: '2026-10-20', location: 'Test studio', notes: '' };
function handler({ authorized = true, failCommit = false } = {}) {
  const records = new Map([['users/customer1', { name: 'Saved Customer', phone: '9876543210', role: 'customer', isActive: true }]]);
  const snapshot = key => ({ exists: records.has(key), data: () => records.get(key) });
  const reference = (name, id) => ({ id, key: `${name}/${id}`, get: async () => snapshot(`${name}/${id}`) });
  const collection = name => ({
    doc: id => reference(name, id),
    where(field, operation, value) {
      return { limit() { return this; }, async get() {
        const docs = [...records].filter(([key, data]) => key.startsWith(name + '/') && (operation === 'in' ? value.includes(data[field]) : data[field] === value)).map(([key, data]) => ({ id: key.split('/')[1], data: () => data }));
        return { docs, empty: !docs.length };
      } };
    },
  });
  let queue = Promise.resolve();
  const db = { collection, runTransaction(callback) {
    const run = queue.then(async () => {
      const pending = [];
      await callback({ get: async ref => snapshot(ref.key), create: (ref, data) => pending.push([ref.key, data]) });
      if (failCommit) throw new Error('commit failed');
      for (const [key] of pending) if (records.has(key)) throw new Error('duplicate');
      for (const [key, data] of pending) records.set(key, data);
    });
    queue = run.catch(() => {});
    return run;
  } };
  const route = compile('../app/api/admin/new-job/route.ts', {
    'next/server': { NextResponse: { json: (data, opts = {}) => ({ data, status: opts.status || 200 }) } },
    'firebase-admin/firestore': { FieldValue: { serverTimestamp: () => 'server-time' }, Timestamp: { fromDate: date => date } },
    '@/lib/auth': { verifyAdmin: async () => authorized ? { uid: 'admin1' } : null },
    '@/lib/firebase-admin': { adminDb: db }, '@/lib/new-job': jobModule,
    '@/lib/request-origin': originModule,
  });
  const request = (data = payload, origin = 'https://studio.test') => ({ headers: new Headers({ origin }), nextUrl: new URL('https://studio.test/api/admin/new-job'), json: async () => data });
  return { route, request, records };
}
test('write rejects missing admin session and cross-origin requests', async () => {
  const unauth = handler({ authorized: false });
  assert.equal((await unauth.route.POST(unauth.request())).status, 401);
  const auth = handler();
  assert.equal((await auth.route.POST(auth.request(payload, 'https://other.test'))).status, 403);
  assert.equal(auth.records.size, 1);
});
test('write validates fields and does not create a job on invalid input', async () => {
  const h = handler();
  assert.equal((await h.route.POST(h.request({ ...payload, date: '2026-02-30' }))).status, 400);
  assert.equal(h.records.size, 1);
});
test('existing customer details come from the saved profile', async () => {
  const h = handler();
  assert.equal((await h.route.POST(h.request())).status, 200);
  const record = h.records.get(`bookings/${payload.requestId}`);
  assert.equal(record.customerName, 'Saved Customer');
  assert.equal(record.customerId, 'customer1');
  assert.equal(record.paymentStatus, 'unpaid');
});
test('simultaneous requests create one job and one request receipt', async () => {
  const h = handler();
  const results = await Promise.all([h.route.POST(h.request()), h.route.POST(h.request())]);
  assert.deepEqual(results.map(result => result.status), [200, 200]);
  assert.equal([...h.records.keys()].filter(key => key.startsWith('bookings/')).length, 1);
  assert.equal([...h.records.keys()].filter(key => key.startsWith('adminJobRequests/')).length, 1);
});
test('changed details or job kind with an already saved request id are rejected', async () => {
  const h = handler();
  await h.route.POST(h.request());
  assert.equal((await h.route.POST(h.request({ ...payload, location: 'Different venue' }))).status, 409);
  assert.equal((await h.route.POST(h.request({ ...payload, kind: 'wedding', brideName: 'Bride', groomName: 'Groom' }))).status, 409);
  assert.equal([...h.records.keys()].filter(key => key.startsWith('weddings/')).length, 0);
});
test('failed transactions leave neither a customer nor a job nor a request receipt', async () => {
  const h = handler({ failCommit: true });
  const response = await h.route.POST(h.request({ ...payload, customerId: undefined, customerPhone: '9988776655' }));
  assert.equal(response.status, 500);
  assert.equal(h.records.size, 1);
});
test('new walk-in profile and job are created together', async () => {
  const h = handler();
  assert.equal((await h.route.POST(h.request({ ...payload, customerId: undefined, customerPhone: '9988776655' }))).status, 200);
  const job = h.records.get(`bookings/${payload.requestId}`);
  const customer = h.records.get(`users/${job.customerId}`);
  assert.equal(customer.source, 'studio_walkin');
  assert.equal(customer.phone, '9988776655');
  assert.equal(customer.role, 'customer');
});
