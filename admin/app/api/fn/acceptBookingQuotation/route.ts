import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';

const Schema = z.object({ bookingId: z.string().min(1) });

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
      throw new FnError('Quotation is not ready to accept', 409);
    }
    await ref.update({
      'quotation.status': 'accepted',
      'quotation.acceptedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    await notifyAllAdmins(
      'Quotation accepted',
      `${booking.customerName ?? 'Customer'} accepted the quotation`,
      { type: 'quotation_accepted', bookingId: input.bookingId },
    );
    return { success: true };
  },
  { schema: Schema },
);
