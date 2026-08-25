import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';

const Schema = z.object({ bookingId: z.string().min(1) });

/**
 * Customer declines a sent quotation (e.g. the price doesn't work for them).
 * Marks the quotation `rejected` so the studio can revise & resend — mirrors
 * acceptBookingQuotation on the accept side.
 */
export const POST = defineFn(
  async (ctx, input) => {
    const ref = adminDb.collection('bookings').doc(input.bookingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;
    if (booking.customerId !== ctx.uid) {
      throw new FnError('Not your booking', 403);
    }
    if (booking.quotation?.status !== 'sent') {
      throw new FnError('There is no open quotation to decline', 409);
    }
    await ref.update({
      'quotation.status': 'rejected',
      updatedAt: FieldValue.serverTimestamp(),
    });
    await notifyAllAdmins(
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
