const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { serverFlow } = require('./helpers/server-flow.cjs');

test('customer job counts and history include wedding projects as well as session bookings', async () => {
  const h = serverFlow({
    'users/customer': { role: 'customer', name: 'Client' },
    'bookings/b1': { customerId: 'customer', serviceType: 'portrait', price: 10000, createdAt: '2026-01-01' },
    'weddings/w1': { customerId: 'customer', brideName: 'Ananya', groomName: 'Arjun', weddingDate: '2027-01-15', primaryLocation: 'Venue', quotation: { totalAmount: 100000 }, status: 'active', createdAt: '2026-02-01' },
    'weddings/other': { customerId: 'another' },
    'payments/p1': { customerId: 'customer', status: 'paid', amount: 20000 },
  });
  const data = h.module(path.resolve(__dirname, '../lib/customer-data.ts'));
  const customers = await data.loadCustomers();
  assert.equal(customers[0].totalBookings, 2);
  assert.equal(customers[0].totalPaid, 20000);
  const history = await data.loadCustomerBookings('customer');
  assert.deepEqual(history.map(row => [row.id, row.kind]), [['w1', 'wedding'], ['b1', 'booking']]);
  assert.equal(history[0].eventLocation, 'Venue');
  assert.equal(history[0].price, 100000);
});
