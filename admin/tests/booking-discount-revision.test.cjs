const { test } = require('node:test');
const assert = require('node:assert/strict');
const { serverFlow } = require('./helpers/server-flow.cjs');

const seed = quotation => ({
  'users/admin': { role: 'admin', isActive: true },
  'bookings/b1': {
    status: 'quotation_sent', customerId: 'customer', customerName: 'Customer', paymentStatus: 'unpaid',
    quotation: { status: 'sent', version: 1, totalAmount: 50000, ...quotation },
    advance: { status: 'not_requested' },
  },
});

test('updating a booking discount replaces the earlier discount instead of stacking it', async () => {
  const h = serverFlow(seed({}));
  const discount = h.handler('applyBookingDiscount', 'bookings');
  assert.equal((await discount({ bookingId: 'b1', amountPaise: 10000, reason: 'referral' })).newTotal, 40000);
  assert.equal((await discount({ bookingId: 'b1', amountPaise: 5000, reason: 'smaller' })).newTotal, 45000);
  const booking = h.records.get('bookings/b1');
  assert.equal(booking.quotation.totalAmount, 45000);
  assert.equal(booking.price, 45000);
  assert.equal(booking.quotation.discount.amountPaise, 5000);
  assert.equal((await discount({ bookingId: 'b1', percent: 10, reason: 'festival' })).newTotal, 45000);
});

for (const cloud of [false, true]) {
  test(`${cloud ? 'callable' : 'Next'}: a revised booking quotation clears the old discount`, async () => {
    const h = serverFlow(seed({ totalAmount: 40000, discount: { amountPaise: 10000, reason: 'referral' } }), { cloud });
    const send = h.handler('sendBookingQuotation', 'bookings');
    await send({ bookingId: 'b1', lineItems: [{ label: 'Shoot', amount: 60000 }], notes: 'Revised' });
    const quote = h.records.get('bookings/b1').quotation;
    assert.equal(quote.totalAmount, 60000);
    assert.equal(quote.discount, null);
  });
}
