import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';

/**
 * Cancel a balance-payment request that the customer hasn't paid yet.
 *
 * Resets `paymentStatus` to 'unpaid' and clears the order ID so the admin
 * can issue a fresh request (with a new amount, e.g. after a discount).
 *
 * Refuses to cancel if `paymentStatus` is already 'paid'.
 */
const Schema = z.object({
  bookingId: z.string().min(1),
  reason: z.string().max(280).optional(),
});

export const POST = defineFn(
  async (ctx, input) => {
    const ref = adminDb.collection('bookings').doc(input.bookingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;

    if (booking.paymentStatus === 'paid') {
      throw new FnError('Booking already paid; cannot cancel request', 409);
    }
    if (booking.paymentStatus !== 'requested') {
      throw new FnError('No active payment request to cancel', 409);
    }

    const previousOrderId = booking.paymentOrderId ?? null;

    // Mark the previous payment record as cancelled (best-effort; don't block)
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
            cancellationReason: input.reason ?? null,
          });
        }
      } catch (err) {
        // Don't fail the whole cancel if the audit write fails; the booking
        // state is the source of truth for UI.
        console.warn('Failed to update payment audit record', err);
      }
    }

    await ref.update({
      paymentStatus: 'unpaid',
      paymentOrderId: null,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { ok: true, cancelledOrderId: previousOrderId };
  },
  { schema: Schema, requireRole: 'admin' },
);
