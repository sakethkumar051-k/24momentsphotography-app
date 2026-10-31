const { test } = require('node:test');
const assert = require('node:assert/strict');
const { serverFlow } = require('./helpers/server-flow.cjs');

const parent = (kind, extra = {}) => ({
  'users/admin': { role: 'admin', isActive: true },
  [`${kind === 'booking' ? 'bookings' : 'weddings'}/p1`]: {
    status: kind === 'booking' ? 'confirmed' : 'active', customerId: 'customer',
    quotation: { status: 'accepted', totalAmount: 10000 }, price: 10000,
    advance: { status: 'paid', amount: 2000, paidAmount: 2000 }, totalInstallments: 0,
    ...extra,
  },
});

for (const cloud of [false, true]) {
  for (const kind of ['booking', 'wedding']) {
    const label = `${cloud ? 'callable' : 'Next'} ${kind}`;
    const folder = kind === 'booking' ? 'bookings' : 'weddings';
    const method = kind === 'booking' ? 'createBookingInstallment' : 'createInstallment';
    const key = `${kind}Id`;
    test(`${label}: simultaneous part payments cannot reserve more than the quoted balance`, async () => {
      const h = serverFlow(parent(kind), { cloud });
      const create = h.handler(method, folder);
      const results = await Promise.allSettled([
        create({ [key]: 'p1', amount: 5000, installmentNumber: 1 }),
        create({ [key]: 'p1', amount: 5000, installmentNumber: 2 }),
      ]);
      assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
      assert.equal(h.records.get(`${folder}/p1`).totalInstallments, 1);
      assert.equal([...h.records.keys()].filter(key => key.startsWith('installments/')).length, 1);
    });
    test(`${label}: a retried installment number cannot create a second invoice`, async () => {
      const h = serverFlow(parent(kind), { cloud });
      const create = h.handler(method, folder);
      await create({ [key]: 'p1', amount: 1000, installmentNumber: 1 });
      await assert.rejects(create({ [key]: 'p1', amount: 1000, installmentNumber: 1 }), /installment number/i);
      assert.equal(h.records.get(`${folder}/p1`).totalInstallments, 1);
    });
    test(`${label}: installment and parent counter roll back together on a failed commit`, async () => {
      const h = serverFlow(parent(kind), { cloud, failCommit: true });
      await assert.rejects(h.handler(method, folder)({ [key]: 'p1', amount: 1000, installmentNumber: 1 }), /Injected commit failure/);
      assert.equal(h.records.get(`${folder}/p1`).totalInstallments, 0);
      assert.equal([...h.records.keys()].filter(key => key.startsWith('installments/')).length, 0);
    });
    test(`${label}: legacy paid advance amounts still cap the remaining balance`, async () => {
      const h = serverFlow(parent(kind, { advance: { status: 'paid', amount: 8000 } }), { cloud });
      await assert.rejects(h.handler(method, folder)({ [key]: 'p1', amount: 3000, installmentNumber: 1 }), /remaining balance/i);
    });
    test(`${label}: malformed due dates are rejected before any schedule write`, async () => {
      const h = serverFlow(parent(kind), { cloud });
      await assert.rejects(h.handler(method, folder)({ [key]: 'p1', amount: 3000, installmentNumber: 1, dueDate: 'not-a-date' }));
      assert.equal(h.records.get(`${folder}/p1`).totalInstallments, 0);
    });
  }
  test(`${cloud ? 'callable' : 'Next'}: a paid booking advance cannot be requested and collected again`, async () => {
    const h = serverFlow(parent('booking'), { cloud });
    await assert.rejects(h.handler('setBookingAdvance', 'bookings')({ bookingId: 'p1', percentage: 30 }), /already paid/i);
    assert.equal(h.records.get('bookings/p1').advance.paidAmount, 2000);
    assert.equal(h.records.get('bookings/p1').advance.status, 'paid');
  });
  test(`${cloud ? 'callable' : 'Next'}: cancelled bookings cannot request a new advance`, async () => {
    const h = serverFlow(parent('booking', { status: 'cancelled', advance: { status: 'not_requested' } }), { cloud });
    await assert.rejects(h.handler('setBookingAdvance', 'bookings')({ bookingId: 'p1', percentage: 30 }), /cancelled/i);
  });
  test(`${cloud ? 'callable' : 'Next'}: fully settled bookings cannot create additional part payments`, async () => {
    const h = serverFlow(parent('booking', { paymentStatus: 'paid' }), { cloud });
    await assert.rejects(h.handler('createBookingInstallment', 'bookings')({ bookingId: 'p1', amount: 1000, installmentNumber: 1 }), /fully paid/i);
  });
  test(`${cloud ? 'callable' : 'Next'}: completed weddings can still request their outstanding settlement`, async () => {
    const h = serverFlow(parent('wedding', { status: 'completed' }), { cloud });
    await h.handler('createInstallment', 'weddings')({ weddingId: 'p1', amount: 8000, installmentNumber: 1 });
    assert.equal(h.records.get('installments/new-1').amount, 8000);
  });
}
test('Next: discount and installment races cannot jointly underfund an existing schedule', async () => {
  const h = serverFlow(parent('booking'));
  const pause = h.pause('installments');
  const discounting = h.handler('applyBookingDiscount')({ bookingId: 'p1', amountPaise: 5000, reason: 'Customer loyalty' });
  await pause.started;
  await h.handler('createBookingInstallment')({ bookingId: 'p1', amount: 6000, installmentNumber: 1 });
  pause.release();
  await assert.rejects(discounting, /scheduled/i);
  assert.equal(h.records.get('bookings/p1').quotation.totalAmount, 10000);
});
test('Next: an advance request racing received cash cannot reset the committed receipt', async () => {
  const h = serverFlow(parent('booking', { advance: { status: 'requested', amount: 2000 } }));
  const pause = h.pause('bookings/p1');
  const requesting = h.handler('setBookingAdvance')({ bookingId: 'p1', percentage: 30 });
  await pause.started;
  await h.handler('recordOfflinePayment')({ parentType: 'booking', parentId: 'p1', target: 'advance', amount: 2000, method: 'cash' });
  pause.release();
  await assert.rejects(requesting, /already paid/i);
  assert.equal(h.records.get('bookings/p1').advance.status, 'paid');
});
test('Next: a wedding advance request racing received cash cannot reset the active wedding', async () => {
  const h = serverFlow(parent('wedding', { status: 'quotation_accepted', advance: { status: 'requested', amount: 2000 } }));
  const pause = h.pause('weddings/p1');
  const requesting = h.handler('setAdvance')({ weddingId: 'p1', advanceAmount: 3000 });
  await pause.started;
  await h.handler('recordOfflinePayment')({ parentType: 'wedding', parentId: 'p1', target: 'advance', amount: 2000, method: 'cash' });
  pause.release();
  await assert.rejects(requesting, /accepted first/i);
  assert.equal(h.records.get('weddings/p1').status, 'active');
  assert.equal(h.records.get('weddings/p1').advance.status, 'paid');
});

for (const kind of ['booking', 'wedding']) {
  test(`Next ${kind}: discounts cannot undercut already scheduled part payments`, async () => {
    const h = serverFlow({ ...parent(kind),
      'installments/i1': { [`${kind}Id`]: 'p1', amount: 4000, status: 'paid' },
      'installments/i2': { [`${kind}Id`]: 'p1', amount: 3000, status: 'requested' },
    });
    const discount = h.handler(kind === 'booking' ? 'applyBookingDiscount' : 'applyWeddingDiscount');
    await assert.rejects(discount({ [`${kind}Id`]: 'p1', amountPaise: 2000, reason: 'Customer loyalty' }), /scheduled|payments/i);
    assert.equal(h.records.get(`${kind === 'booking' ? 'bookings' : 'weddings'}/p1`).quotation.totalAmount, 10000);
    const allowed = await discount({ [`${kind}Id`]: 'p1', amountPaise: 1000, reason: 'Customer loyalty' });
    assert.equal(allowed.newTotal, 9000);
  });
}
test('Next booking: balance cash cannot settle the same money as open scheduled installments', async () => {
  const h = serverFlow({ ...parent('booking'), 'installments/i1': { bookingId: 'p1', status: 'requested', amount: 3000 } });
  const pay = h.handler('recordOfflinePayment');
  await assert.rejects(pay({ parentType: 'booking', parentId: 'p1', target: 'balance', amount: 8000, method: 'cash' }), /scheduled|installments/i);
  assert.equal(h.records.get('bookings/p1').paymentStatus, undefined);
});
test('Next booking: installment cash is blocked after legacy final balance settlement', async () => {
  const h = serverFlow({ ...parent('booking', { paymentStatus: 'paid' }),
    'installments/i1': { bookingId: 'p1', status: 'requested', amount: 3000 },
  });
  await assert.rejects(h.handler('recordOfflinePayment')({ parentType: 'booking', parentId: 'p1', target: 'installment', installmentId: 'i1', amount: 3000, method: 'cash' }), /fully paid/i);
  assert.equal(h.records.get('installments/i1').status, 'requested');
});
test('Next wedding: cash against an old advance request cannot reactivate a cancelled wedding', async () => {
  const h = serverFlow(parent('wedding', { status: 'cancelled', advance: { status: 'requested', amount: 2000 } }));
  await assert.rejects(h.handler('recordOfflinePayment')({ parentType: 'wedding', parentId: 'p1', target: 'advance', amount: 2000, method: 'cash' }), /cancelled/i);
  assert.equal(h.records.get('weddings/p1').status, 'cancelled');
  assert.equal(h.records.get('weddings/p1').advance.status, 'requested');
});
