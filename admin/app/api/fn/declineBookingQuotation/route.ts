import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';

const Schema = z.object({
  bookingId: z.string().min(1),
  expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
});

/**
 * Customer declines a sent quotation (e.g. the price doesn't work for them).
 * Marks the quotation `rejected` so the studio can revise & resend — mirrors
 * acceptBookingQuotation on the accept side.
 */
export const POST = defineFn(
  async (ctx, input) => {
    const ref = adminDb.collection('bookings').doc(input.bookingId);
    const outcome = await adminDb.runTransaction(async transaction => {
    const snap = await transaction.get(ref);
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;
    if (booking.customerId !== ctx.uid) {
      throw new FnError('Not your booking', 403);
    }
    const version = booking.quotation?.version ?? 0;
    if ((input.expectedVersion !== undefined && input.expectedVersion !== version) || (input.expectedVersion === undefined && version > 1)) {
      throw new FnError('This quotation changed. Open the latest version before declining; update the app if needed.', 409);
    }
    if (booking.quotation?.status === 'rejected') return { changed: false, booking };
    if (booking.quotation?.status !== 'sent') {
      throw new FnError('There is no open quotation to decline', 409);
    }
    transaction.update(ref, {
      'quotation.status': 'rejected',
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { changed: true, booking };
    });
    const { booking } = outcome;
    if (outcome.changed) await notifyAllAdmins(
      'Quotation declined',
      `${booking.customerName ?? 'Customer'} declined the quotation (${(
        (booking.quotation.totalAmount ?? 0) / 100
      ).toLocaleString('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
      })}). Revise and resend.`,
      { type: 'quotation_rejected', bookingId: input.bookingId },
    );
    return { success: true };
  },
  { schema: Schema },
);
