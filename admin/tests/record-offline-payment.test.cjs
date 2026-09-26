const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const uuid = '8d0d7f16-7a9a-4b53-95db-a5bf09e6ed31';

function loadHandler(seed, options = {}) {
  const records = new Map(Object.entries(seed));
  const notifications = [];
  let queue = Promise.resolve();
  const collection = (name) => ({
    doc: (id = `new-${records.size}`) => ({ path: `${name}/${id}` }),
    where: (field, op, value) => ({ name, field, op, value }),
  });
  const db = {
    collection,
    runTransaction: (callback) => {
      const run = queue.then(async () => {
        const writes = [];
        const tx = {
          get: async (ref) => {
            if (ref.name) {
              const docs = [...records].filter(([key, value]) =>
                key.startsWith(`${ref.name}/`) && value[ref.field] === ref.value,
              ).map(([key, value]) => ({ id: key.split('/').at(-1), data: () => structuredClone(value) }));
              return { docs };
            }
            const value = records.get(ref.path);
            return { exists: Boolean(value), data: () => value && structuredClone(value) };
          },
          update: (ref, fields) => writes.push(['update', ref.path, fields]),
          create: (ref, fields) => writes.push(['create', ref.path, fields]),
        };
        const result = await callback(tx);
        if (options.failBeforeCommit) throw new Error('Injected commit failure');
        for (const [kind, key] of writes) {
          if (kind === 'create' && records.has(key)) throw new Error('Duplicate create');
        }
        for (const [kind, key, fields] of writes) {
          if (kind === 'create') records.set(key, structuredClone(fields));
          else {
            const value = records.get(key);
            for (const [field, raw] of Object.entries(fields)) {
              const parts = field.split('.');
              let cursor = value;
              for (const part of parts.slice(0, -1)) cursor = cursor[part] ??= {};
              const last = parts.at(-1);
              cursor[last] = raw && raw.__increment !== undefined
                ? (cursor[last] ?? 0) + raw.__increment : raw;
            }
          }
        }
        return result;
      });
      queue = run.catch(() => {});
      return run;
    },
  };

  class FnError extends Error {
    constructor(message, status = 400) { super(message); this.status = status; }
  }
  const file = path.resolve(__dirname, '../app/api/fn/recordOfflinePayment/route.ts');
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  const mockedRequire = (name) => {
    if (name === 'firebase-admin/firestore') return {
      FieldValue: {
        increment: (n) => ({ __increment: n }),
        serverTimestamp: () => 'server-now',
      },
    };
    if (name === '@/lib/firebase-admin') return { adminDb: db };
    if (name === '@/lib/api-fn') return { defineFn: (handler) => handler, FnError };
    if (name === '@/lib/notifications') return {
      sendPushNotification: async (...args) => {
        notifications.push(args);
        if (options.failNotification) throw new Error('Injected push failure');
      },
    };
    if (name === '@/lib/payment-methods') return { OFFLINE_METHOD_LABELS: { cash: 'Cash' } };
    return require(name);
  };
  new Function('require', 'module', 'exports', compiled)(mockedRequire, mod, mod.exports);
  return { handler: mod.exports.POST, records, notifications, FnError };
}

const input = (changes = {}) => ({
  parentType: 'wedding', parentId: 'w1', target: 'advance', amount: 12345,
  idempotencyKey: uuid, method: 'cash', reference: '', note: '',
  receivedAt: '2026-09-26T06:30:00.000Z', ...changes,
});

test('duplicate or simultaneous cash requests create one settlement and one notification', async () => {
  const h = loadHandler({
    'weddings/w1': { status: 'advance_pending', customerId: 'c1', advance: { status: 'requested', amount: 12345 } },
  });
  const [a, b] = await Promise.all([
    h.handler({ uid: 'admin' }, input()),
    h.handler({ uid: 'admin' }, input()),
  ]);
  assert.deepEqual([a.alreadyRecorded, b.alreadyRecorded].sort(), [false, true]);
  assert.equal(h.records.get('weddings/w1').advance.paidAmount, 12345);
  assert.equal([...h.records.keys()].filter((k) => k.startsWith('payments/')).length, 1);
  assert.equal(h.notifications.length, 1);
});

test('wrong amount and a failed commit leave no paid status or ledger', async () => {
  const seed = { 'weddings/w1': { status: 'advance_pending', advance: { status: 'requested', amount: 12345 } } };
  const h = loadHandler(seed);
  await assert.rejects(h.handler({ uid: 'admin' }, input({ amount: 12300 })), /must match/);
  assert.equal(h.records.get('weddings/w1').advance.status, 'requested');
  assert.equal([...h.records.keys()].filter((k) => k.startsWith('payments/')).length, 0);
  const failed = loadHandler(seed, { failBeforeCommit: true });
  await assert.rejects(failed.handler({ uid: 'admin' }, input()), /Injected commit failure/);
  assert.equal(failed.records.get('weddings/w1').advance.status, 'requested');
  assert.equal([...failed.records.keys()].filter((k) => k.startsWith('payments/')).length, 0);
});

test('installment ownership, exact amount and count are checked together', async () => {
  const h = loadHandler({
    'weddings/w1': { status: 'active', paidInstallmentsCount: 0, advance: { status: 'paid', paidAmount: 100 } },
    'installments/i1': { weddingId: 'w1', status: 'pending', amount: 3600000 },
  });
  await assert.rejects(h.handler({ uid: 'admin' }, input({ target: 'installment', installmentId: 'i1' })), /must match/);
  await h.handler({ uid: 'admin' }, input({ target: 'installment', installmentId: 'i1', amount: 3600000 }));
  assert.equal(h.records.get('installments/i1').status, 'paid');
  assert.equal(h.records.get('weddings/w1').paidInstallmentsCount, 1);
  assert.equal(h.records.get(`payments/offline_${uuid}`).amount, 3600000);
});

test('booking balance accounts for paid advance and paid installments', async () => {
  const h = loadHandler({
    'bookings/b1': {
      status: 'confirmed', paymentStatus: 'requested',
      quotation: { totalAmount: 18000000 },
      advance: { status: 'paid', paidAmount: 5400000 },
    },
    'installments/i1': { bookingId: 'b1', status: 'paid', amount: 3600000 },
  });
  const base = input({ parentType: 'booking', parentId: 'b1', target: 'balance' });
  await assert.rejects(h.handler({ uid: 'admin' }, { ...base, amount: 12600000 }), /outstanding balance/);
  await h.handler({ uid: 'admin' }, { ...base, amount: 9000000 });
  assert.equal(h.records.get('bookings/b1').paymentStatus, 'paid');
  assert.equal(h.records.get(`payments/offline_${uuid}`).amount, 9000000);
});

test('a failed push does not make committed cash appear failed to the operator', async () => {
  const h = loadHandler({
    'weddings/w1': { status: 'advance_pending', customerId: 'c1', advance: { status: 'requested', amount: 12345 } },
  }, { failNotification: true });
  const priorError = console.error;
  console.error = () => {};
  try {
    const result = await h.handler({ uid: 'admin' }, input());
    assert.equal(result.success, true);
    assert.equal(h.records.get('weddings/w1').advance.status, 'paid');
    assert.equal(h.records.get(`payments/offline_${uuid}`).amount, 12345);
  } finally {
    console.error = priorError;
  }
});
