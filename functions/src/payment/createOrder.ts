import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { db } from '../lib/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { sendPushNotification } from '../notifications/send';
import Razorpay from 'razorpay';

const inputSchema = z.object({
  bookingId: z.string().min(1),
});

export const createPaymentOrder = onCall({ region: 'asia-south1' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Must be logged in');
  }

  const callerDoc = await db.collection('users').doc(request.auth.uid).get();
  if (callerDoc.data()?.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Admin only');
  }

  let input;
  try {
    input = inputSchema.parse(request.data);
  } catch {
    throw new HttpsError('invalid-argument', 'Invalid input');
  }

  try {
    const bookingRef = db.collection('bookings').doc(input.bookingId);
    const bookingSnap = await bookingRef.get();

    if (!bookingSnap.exists) {
      throw new HttpsError('not-found', 'Booking not found');
    }

    const booking = bookingSnap.data()!;

    if (booking.price === null || booking.price === undefined) {
      throw new HttpsError('failed-precondition', 'Set a price before requesting payment');
    }

    if (booking.paymentStatus === 'requested') {
      throw new HttpsError('failed-precondition', 'Payment already requested');
    }
    if (booking.paymentStatus === 'paid') {
      throw new HttpsError('failed-precondition', 'Booking already paid');
    }

    // Balance = total price minus any advance already paid. For legacy
    // bookings without an advance, this collapses to the full price.
    const advancePaid = booking.advance?.status === 'paid'
      ? (booking.advance.paidAmount ?? 0)
      : 0;
    const balanceAmount = Math.max(0, booking.price - advancePaid);
    if (balanceAmount <= 0) {
      throw new HttpsError(
        'failed-precondition',
        'No balance remaining — booking is already fully paid',
      );
    }

    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID!,
      key_secret: process.env.RAZORPAY_KEY_SECRET!,
    });

    const order = await razorpay.orders.create({
      amount: balanceAmount,
      currency: 'INR',
      receipt: input.bookingId,
    });

    const batch = db.batch();

    const paymentRef = db.collection('payments').doc();
    batch.set(paymentRef, {
      bookingId: input.bookingId,
      customerId: booking.customerId,
      amount: balanceAmount,
      currency: 'INR',
      razorpayOrderId: order.id,
      razorpayPaymentId: null,
      razorpaySignature: null,
      status: 'created',
      failureReason: null,
      createdAt: FieldValue.serverTimestamp(),
      paidAt: null,
    });

    batch.update(bookingRef, {
      paymentStatus: 'requested',
      paymentOrderId: order.id,
      updatedAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    await sendPushNotification(
      booking.customerId,
      'Balance payment requested',
      `₹${balanceAmount / 100} balance due for your booking`,
      { type: 'payment_request', bookingId: input.bookingId }
    );

    return { orderId: order.id, amount: balanceAmount, currency: 'INR' };
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    console.error('createPaymentOrder error:', err);
    throw new HttpsError('internal', 'Operation failed');
  }
});
