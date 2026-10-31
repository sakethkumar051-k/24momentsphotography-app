const { test } = require('node:test');
const assert = require('node:assert/strict');
const { serverFlow } = require('./helpers/server-flow.cjs');

const seed = () => ({
  'users/admin': { role: 'admin', isActive: true },
  'bookings/b1': { status: 'pending', customerId: 'customer', customerName: 'Customer',
    quotation: { status: 'sent', version: 1, totalAmount: 10000 }, price: 10000 },
});
const revised = { bookingId: 'b1', lineItems: [{ label: 'Revised shoot', amount: 20000 }] };

for (const cloud of [false, true]) {
  const label = cloud ? 'callable' : 'Next';
  test(`${label}: concurrent booking accept and resend preserve the accepted terms`, async () => {
    const h = serverFlow(seed(), { cloud });
    const send = h.handler('sendBookingQuotation', 'bookings');
    const accept = h.handler('acceptBookingQuotation', 'bookings');
    const pause = h.pause('bookings/b1');
    const sending = send(revised);
    await pause.started;
    await accept({ bookingId: 'b1', expectedVersion: 1 }, 'customer');
    pause.release();
    await assert.rejects(sending, /Cannot send/);
    assert.equal(h.records.get('bookings/b1').quotation.status, 'accepted');
    assert.equal(h.records.get('bookings/b1').quotation.totalAmount, 10000);
  });
  test(`${label}: stale booking accept rejects revised terms and duplicate accepts notify once`, async () => {
    const h = serverFlow(seed(), { cloud });
    const send = h.handler('sendBookingQuotation', 'bookings');
    const accept = h.handler('acceptBookingQuotation', 'bookings');
    await send(revised);
    await assert.rejects(accept({ bookingId: 'b1', expectedVersion: 1 }, 'customer'), /quotation changed/i);
    await assert.rejects(accept({ bookingId: 'b1' }, 'customer'), /quotation changed/i);
    await Promise.all([accept({ bookingId: 'b1', expectedVersion: 2 }, 'customer'), accept({ bookingId: 'b1', expectedVersion: 2 }, 'customer')]);
    assert.equal(h.notices.length, 2);
    assert.equal(h.records.get('bookings/b1').quotation.version, 2);
  });
  test(`${label}: cancellation cannot be bypassed by accepting a previously sent booking quote`, async () => {
    const data = seed(); data['bookings/b1'].status = 'cancelled';
    const h = serverFlow(data, { cloud });
    await assert.rejects(h.handler('acceptBookingQuotation', 'bookings')({ bookingId: 'b1', expectedVersion: 1 }, 'customer'), /cancelled/i);
    assert.equal(h.records.get('bookings/b1').quotation.status, 'sent');
  });
}
test('Next: stale booking decline cannot reject a revised quote or overwrite acceptance', async () => {
  const h = serverFlow(seed());
  const decline = h.handler('declineBookingQuotation');
  await h.handler('sendBookingQuotation')(revised);
  await assert.rejects(decline({ bookingId: 'b1', expectedVersion: 1 }, 'customer'), /quotation changed/i);
  const pause = h.pause('bookings/b1');
  const declining = decline({ bookingId: 'b1', expectedVersion: 2 }, 'customer');
  await pause.started;
  await h.handler('acceptBookingQuotation')({ bookingId: 'b1', expectedVersion: 2 }, 'customer');
  pause.release();
  await assert.rejects(declining, /no open quotation/i);
  assert.equal(h.records.get('bookings/b1').quotation.status, 'accepted');
});
