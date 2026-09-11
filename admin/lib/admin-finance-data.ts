import { adminDb } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/serialize-firestore';

export function mapAdminDocs(
  snap: { docs: Array<{ id: string; data: () => Record<string, unknown> }> },
  extra?: Record<string, unknown>,
): Array<Record<string, unknown> & { id: string }> {
  return snap.docs.map((d) => ({
    id: d.id,
    ...serializeFirestoreData(d.data() as Record<string, unknown>),
    ...extra,
  }));
}

export async function loadFinanceSnapshot() {
  const [bookingSnap, weddingSnap, paySnap, instSnap] =
    await Promise.all([
      adminDb.collection('bookings').limit(2000).get(),
      adminDb.collection('weddings').limit(2000).get(),
      adminDb.collection('payments').limit(10000).get(),
      adminDb.collection('installments').limit(5000).get(),
    ]);

  return {
    bookings: mapAdminDocs(bookingSnap, { kind: 'booking' }),
    weddings: mapAdminDocs(weddingSnap, { kind: 'wedding' }),
    payments: mapAdminDocs(paySnap),
    installments: mapAdminDocs(instSnap),
  };
}
