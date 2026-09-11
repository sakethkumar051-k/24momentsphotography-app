import { z } from 'zod';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';

const Schema = z.object({
  bookingId: z.string().min(1),
});

/** Ping every admin after a customer submits a session request. */
export const POST = defineFn(
  async (ctx, input) => {
    const snap = await adminDb.collection('bookings').doc(input.bookingId).get();
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;
    if (booking.customerId !== ctx.uid && ctx.role !== 'admin') {
      throw new FnError('Not your booking', 403);
    }
    await notifyAllAdmins(
      'New booking request',
      `${booking.customerName ?? 'A customer'} requested a ${
        booking.serviceType ?? 'photography'
      } session`,
      { type: 'booking_created', bookingId: input.bookingId },
    );
    return { success: true };
  },
  { schema: Schema, requireRole: ['customer', 'admin'] },
);
