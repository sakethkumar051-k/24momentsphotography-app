import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';

const Schema = z.object({
  bookingId: z.string().min(1),
  percentage: z.number().int().min(1).max(100),
});

export const POST = defineFn(
  async (_ctx, input) => {
    const ref = adminDb.collection('bookings').doc(input.bookingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;
    if (booking.quotation?.status !== 'accepted') {
      throw new FnError('Customer must accept the quotation first', 409);
    }
    const total = booking.quotation?.totalAmount;
    if (!total || total <= 0) {
      throw new FnError('Quotation total is missing', 409);
    }

    const advanceAmount = Math.round((total * input.percentage) / 100);
    if (advanceAmount <= 0) {
      throw new FnError('Computed advance amount must be greater than zero');
    }

    await ref.update({
      status: booking.status === 'pending' ? 'confirmed' : booking.status,
      'advance.status': 'requested',
      'advance.percentage': input.percentage,
      'advance.amount': advanceAmount,
      'advance.razorpayOrderId': null,
      'advance.requestedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const rupees = (advanceAmount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      booking.customerId,
      'Cash advance due',
      `Please pay ₹${rupees} in cash at the studio (${input.percentage}%) to confirm your photography session.`,
      { type: 'advance_requested', bookingId: input.bookingId },
    );

    return {
      amount: advanceAmount,
      percentage: input.percentage,
      currency: 'INR',
    };
  },
  { schema: Schema, requireRole: 'admin' },
);
