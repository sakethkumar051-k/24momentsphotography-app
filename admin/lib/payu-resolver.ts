import { adminDb } from './firebase-admin';

export type PayUEntityKind =
  | 'booking_balance'
  | 'booking_advance'
  | 'wedding_advance'
  | 'booking_installment'
  | 'wedding_installment';

export interface ResolvedPayUOrder {
  kind: PayUEntityKind;
  /** Path to the Firestore document we'll mutate on success. */
  ref: FirebaseFirestore.DocumentReference;
  /** Top-level booking or wedding the customer owns. */
  parentRef: FirebaseFirestore.DocumentReference;
  amountPaise: number;
  customerId: string;
  customerName: string;
  customerPhone: string;
  /** Email for PayU's required `email` field — falls back gracefully. */
  customerEmail: string;
  productinfo: string;
}

/**
 * Find which booking / wedding / installment / payment doc owns this txnid.
 * Returns null if not found. Used by both the hosted PayU page (to render
 * the form) and the callback (to apply the result).
 *
 * Runs all four lookups in parallel so the page renders ~4× faster on cold
 * starts.
 */
export async function resolvePayUOrder(
  txnid: string,
): Promise<ResolvedPayUOrder | null> {
  const t0 = Date.now();
  const [paymentsSnap, bAdvSnap, wAdvSnap, instSnap] = await Promise.all([
    adminDb
      .collection('payments')
      .where('razorpayOrderId', '==', txnid)
      .limit(1)
      .get(),
    adminDb
      .collection('bookings')
      .where('advance.razorpayOrderId', '==', txnid)
      .limit(1)
      .get(),
    adminDb
      .collection('weddings')
      .where('advance.razorpayOrderId', '==', txnid)
      .limit(1)
      .get(),
    adminDb
      .collection('installments')
      .where('razorpayOrderId', '==', txnid)
      .limit(1)
      .get(),
  ]);
  console.log(`[payu-resolver] lookups took ${Date.now() - t0}ms for ${txnid}`);

  if (!paymentsSnap.empty) {
    const paymentDoc = paymentsSnap.docs[0];
    const payment = paymentDoc.data();
    const bookingRef = adminDb.collection('bookings').doc(payment.bookingId);
    const [bookingSnap, customer] = await Promise.all([
      bookingRef.get(),
      fetchCustomer(payment.customerId),
    ]);
    const booking = bookingSnap.data() ?? {};
    return {
      kind: 'booking_balance',
      ref: paymentDoc.ref,
      parentRef: bookingRef,
      amountPaise: payment.amount ?? 0,
      customerId: payment.customerId,
      customerName: booking.customerName ?? customer.name,
      customerPhone: booking.customerPhone ?? customer.phone,
      customerEmail: customer.email,
      productinfo: `Booking balance — ${booking.serviceType ?? 'session'}`,
    };
  }

  if (!bAdvSnap.empty) {
    const bookingDoc = bAdvSnap.docs[0];
    const booking = bookingDoc.data();
    const customer = await fetchCustomer(booking.customerId);
    return {
      kind: 'booking_advance',
      ref: bookingDoc.ref,
      parentRef: bookingDoc.ref,
      amountPaise: booking.advance?.amount ?? 0,
      customerId: booking.customerId,
      customerName: booking.customerName ?? customer.name,
      customerPhone: booking.customerPhone ?? customer.phone,
      customerEmail: customer.email,
      productinfo: `Advance — ${booking.serviceType ?? 'booking'}`,
    };
  }

  if (!wAdvSnap.empty) {
    const weddingDoc = wAdvSnap.docs[0];
    const wedding = weddingDoc.data();
    const customer = await fetchCustomer(wedding.customerId);
    return {
      kind: 'wedding_advance',
      ref: weddingDoc.ref,
      parentRef: weddingDoc.ref,
      amountPaise: wedding.advance?.amount ?? 0,
      customerId: wedding.customerId,
      customerName: wedding.customerName ?? customer.name,
      customerPhone: wedding.customerPhone ?? customer.phone,
      customerEmail: customer.email,
      productinfo: `Wedding advance — ${wedding.brideName ?? ''} & ${wedding.groomName ?? ''}`,
    };
  }

  if (!instSnap.empty) {
    const instDoc = instSnap.docs[0];
    const inst = instDoc.data();
    const isBooking = typeof inst.bookingId === 'string';
    const parentColl = isBooking ? 'bookings' : 'weddings';
    const parentId = inst.bookingId ?? inst.weddingId;
    const parentRef = adminDb.collection(parentColl).doc(parentId);
    const parentSnap = await parentRef.get();
    const parent = parentSnap.data() ?? {};
    const customer = await fetchCustomer(parent.customerId);
    return {
      kind: isBooking ? 'booking_installment' : 'wedding_installment',
      ref: instDoc.ref,
      parentRef,
      amountPaise: inst.amount ?? 0,
      customerId: parent.customerId,
      customerName: parent.customerName ?? customer.name,
      customerPhone: parent.customerPhone ?? customer.phone,
      customerEmail: customer.email,
      productinfo: `Installment ${inst.installmentNumber ?? ''} — ${parent.brideName ? `${parent.brideName} & ${parent.groomName}` : (parent.serviceType ?? 'booking')}`,
    };
  }

  return null;
}

async function fetchCustomer(uid: string): Promise<{
  name: string;
  phone: string;
  email: string;
}> {
  const snap = await adminDb.collection('users').doc(uid).get();
  const data = snap.data() ?? {};
  return {
    name: (data.name as string) ?? 'Customer',
    phone: (data.phone as string) ?? '',
    // PayU rejects empty emails — fall back to a placeholder if the user
    // doesn't have one registered.
    email: (data.email as string) ?? `${uid}@placeholder.team24moments.com`,
  };
}
