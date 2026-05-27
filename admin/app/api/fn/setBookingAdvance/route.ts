import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import { createPaymentOrderUniversal } from '@/lib/payment-gateway';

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

    const order = await createPaymentOrderUniversal({
      amount: advanceAmount,
      receipt: `bk_${input.bookingId}_adv`.slice(0, 40),
    });

    await ref.update({
      status: booking.status === 'pending' ? 'confirmed' : booking.status,
      'advance.status': 'requested',
      'advance.percentage': input.percentage,
      'advance.amount': advanceAmount,
      'advance.razorpayOrderId': order.id,
      'advance.requestedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const rupees = (advanceAmount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      booking.customerId,
      'Advance payment requested',
      `Pay ₹${rupees} (${input.percentage}%) to unlock your booking dashboard`,
      { type: 'advance_requested', bookingId: input.bookingId },
    );

    return {
      orderId: order.id,
      amount: advanceAmount,
      percentage: input.percentage,
      currency: 'INR',
    };
  },
  { schema: Schema, requireRole: 'admin' },
);
