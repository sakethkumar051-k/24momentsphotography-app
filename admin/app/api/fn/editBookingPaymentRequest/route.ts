import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import { createPaymentOrderUniversal } from '@/lib/payment-gateway';

/**
 * Edit a pending balance-payment request — change the price (e.g. after a
 * discount) and re-issue the payment order.
 *
 * Only valid when paymentStatus === 'requested' (not paid yet). Cancels
 * the previous order audit record and creates a new payment order for the
 * updated amount.
 */
const Schema = z.object({
  bookingId: z.string().min(1),
  /** New full booking price (paise). The balance is recomputed against advance paid. */
  newPricePaise: z.number().int().min(1),
  reason: z.string().max(280).optional(),
});

export const POST = defineFn(
  async (ctx, input) => {
    const ref = adminDb.collection('bookings').doc(input.bookingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;

    if (booking.paymentStatus === 'paid') {
      throw new FnError('Booking already paid; cannot edit request', 409);
    }
    if (booking.paymentStatus !== 'requested') {
      throw new FnError(
        'No active payment request — set price and request payment instead',
        409,
      );
    }

    const advancePaid =
      booking.advance?.status === 'paid'
        ? booking.advance.paidAmount ?? 0
        : 0;
    const balanceAmount = Math.max(0, input.newPricePaise - advancePaid);
    if (balanceAmount <= 0) {
      throw new FnError(
        'New price would leave no balance to collect',
        400,
      );
    }

    // Cancel previous order audit record (best-effort)
    const previousOrderId = booking.paymentOrderId ?? null;
    if (previousOrderId) {
      try {
        const paymentsSnap = await adminDb
          .collection('payments')
          .where('razorpayOrderId', '==', previousOrderId)
          .where('bookingId', '==', input.bookingId)
          .limit(1)
          .get();
        if (!paymentsSnap.empty) {
          await paymentsSnap.docs[0].ref.update({
            status: 'cancelled',
            cancelledAt: FieldValue.serverTimestamp(),
            cancelledBy: ctx.uid,
            cancellationReason:
              input.reason ?? 'Replaced with edited request',
          });
        }
      } catch (err) {
        console.warn('Failed to mark previous payment cancelled', err);
      }
    }

    // Create the new order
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
      replacesOrderId: previousOrderId,
    });
    batch.update(ref, {
      price: input.newPricePaise,
      'quotation.totalAmount': input.newPricePaise,
      paymentStatus: 'requested',
      paymentOrderId: order.id,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    const rupees = (balanceAmount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      booking.customerId,
      'Payment amount updated',
      `Updated balance: ₹${rupees}. Tap to pay.`,
      { type: 'payment_request', bookingId: input.bookingId },
    );

    return { orderId: order.id, amount: balanceAmount, currency: 'INR' };
  },
  { schema: Schema, requireRole: 'admin' },
);
