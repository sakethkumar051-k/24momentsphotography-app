import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import { createPaymentOrderUniversal } from '@/lib/payment-gateway';

const Schema = z.object({
  bookingId: z.string().min(1),
});

export const POST = defineFn(
  async (_ctx, input) => {
    const ref = adminDb.collection('bookings').doc(input.bookingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;

    if (booking.price === null || booking.price === undefined) {
      throw new FnError('Set a price before requesting payment', 409);
    }
    if (booking.paymentStatus === 'requested') {
      throw new FnError('Payment already requested', 409);
    }
    if (booking.paymentStatus === 'paid') {
      throw new FnError('Booking already paid', 409);
    }

    const advancePaid =
      booking.advance?.status === 'paid'
        ? (booking.advance.paidAmount ?? 0)
        : 0;
    const balanceAmount = Math.max(0, booking.price - advancePaid);
    if (balanceAmount <= 0) {
      throw new FnError(
        'No balance remaining — booking is already fully paid',
        409,
      );
    }

    const order = await createPaymentOrderUniversal({
      amount: balanceAmount,
      receipt: input.bookingId,
    });

    const batch = adminDb.batch();
    const paymentRef = adminDb.collection('payments').doc();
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
    batch.update(ref, {
      paymentStatus: 'requested',
      paymentOrderId: order.id,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    await sendPushNotification(
      booking.customerId,
      'Balance payment requested',
      `₹${balanceAmount / 100} balance due for your booking`,
      { type: 'payment_request', bookingId: input.bookingId },
    );

    return { orderId: order.id, amount: balanceAmount, currency: 'INR' };
  },
  { schema: Schema, requireRole: 'admin' },
);
