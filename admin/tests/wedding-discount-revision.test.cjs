const { test } = require('node:test');
const assert = require('node:assert/strict');
const { serverFlow } = require('./helpers/server-flow.cjs');

const seed = (quotation, status = 'quotation_sent') => ({
  'users/admin': { role: 'admin', isActive: true },
  'weddings/w1': {
    status, customerId: 'customer', customerName: 'Customer',
    quotation: { status: 'sent', version: 1, totalAmount: 305000, ...quotation },
    advance: { status: 'not_requested' },
  },
  'weddings/w1/events/e1': { eventType: 'pre_wedding_shoot', serviceRequirements: {} },
  'weddings/w1/events/e2': { eventType: 'other', customLabel: 'Cocktail Night', serviceRequirements: {} },
});

test('updating a wedding discount replaces the earlier discount instead of stacking it', async () => {
  const h = serverFlow(seed({}));
  const discount = h.handler('applyWeddingDiscount', 'weddings');
  assert.equal((await discount({ weddingId: 'w1', amountPaise: 10000, reason: 'referral' })).newTotal, 295000);
  // The owner changes their mind: the discount should now be 5,000 off the original 3,05,000.
  assert.equal((await discount({ weddingId: 'w1', amountPaise: 5000, reason: 'smaller' })).newTotal, 300000);
  const quote = h.records.get('weddings/w1').quotation;
  assert.equal(quote.totalAmount, 300000);
  assert.equal(quote.discount.amountPaise, 5000);
  // A percentage is also taken from the undiscounted price.
  assert.equal((await discount({ weddingId: 'w1', percent: 10, reason: 'festival' })).newTotal, 274500);
  assert.equal(h.records.get('weddings/w1').quotation.discounts.length, 3);
});

for (const cloud of [false, true]) {
  test(`${cloud ? 'callable' : 'Next'}: a revised quotation clears the old discount and uses readable function names`, async () => {
    const h = serverFlow(seed({ totalAmount: 295000, discount: { amountPaise: 10000, reason: 'referral' } }), { cloud });
    const send = h.handler('sendQuotation', 'weddings');
    await send({ weddingId: 'w1', totalAmount: 305000, eventPrices: [{ eventId: 'e1', price: 200000 }, { eventId: 'e2', price: 100000 }], travelAmount: 5000 });
    const quote = h.records.get('weddings/w1').quotation;
    assert.equal(quote.totalAmount, 305000);
    assert.equal(quote.discount, null);
    assert.deepEqual(quote.lineItems.map(item => item.label), ['Pre Wedding Shoot', 'Cocktail Night', 'Travel']);
  });
}
