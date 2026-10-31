import { adminDb } from '@/lib/firebase-admin';
import { mapAdminDocs } from '@/lib/admin-finance-data';

export async function loadCustomers() {
  const [users, bookings, weddings, payments] = await Promise.all([
    adminDb.collection('users').where('role', '==', 'customer').limit(1000).get(),
    adminDb.collection('bookings').select('customerId').limit(5000).get(),
    adminDb.collection('weddings').select('customerId').limit(5000).get(),
    adminDb.collection('payments').where('status', '==', 'paid').select('customerId', 'amount').limit(10000).get(),
  ]);
  const counts = new Map<string, number>();
  const paid = new Map<string, number>();
  for (const doc of [...bookings.docs, ...weddings.docs]) {
    const id = doc.data().customerId;
    if (typeof id === 'string') counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  for (const doc of payments.docs) {
    const { customerId, amount } = doc.data();
    if (typeof customerId === 'string' && typeof amount === 'number' && Number.isFinite(amount)) {
      paid.set(customerId, (paid.get(customerId) ?? 0) + amount);
    }
  }
  return mapAdminDocs(users).map(row => ({
    uid: row.id,
    name: row.name ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
    isActive: row.isActive !== false,
    createdAt: row.createdAt ?? null,
    totalBookings: counts.get(row.id) ?? 0,
    totalPaid: paid.get(row.id) ?? 0,
  })).sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
}

export async function loadCustomerBookings(customerId: string) {
  const [bookings, weddings] = await Promise.all([
    adminDb.collection('bookings').where('customerId', '==', customerId).limit(1000).get(),
    adminDb.collection('weddings').where('customerId', '==', customerId).limit(1000).get(),
  ]);
  const jobs: Array<Record<string, unknown> & { id: string; kind: string }> = [
    ...mapAdminDocs(bookings).map(row => ({ ...row, kind: 'booking' })),
    ...mapAdminDocs(weddings).map(row => ({ ...row, kind: 'wedding', serviceType: 'wedding',
      customLabel: [row.brideName, row.groomName].filter(Boolean).join(' & '),
      eventDate: row.weddingDate, eventLocation: row.primaryLocation || row.eventLocation,
      price: (row.quotation as { totalAmount?: number } | undefined)?.totalAmount ?? null,
      paymentStatus: row.paymentStatus || 'See payments',
    })),
  ];
  return jobs.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
}
