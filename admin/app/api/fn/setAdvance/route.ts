import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import { createPaymentOrderUniversal } from '@/lib/payment-gateway';

const Schema = z.object({
  weddingId: z.string().min(1),
  advanceAmount: z.number().int().positive(),
});

export const POST = defineFn(
  async (_ctx, input) => {
    const ref = adminDb.collection('weddings').doc(input.weddingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Wedding not found', 404);
    const wedding = snap.data()!;
    if (wedding.status !== 'quotation_accepted') {
      throw new FnError('Quotation must be accepted first', 409);
    }
    const total = wedding.quotation?.totalAmount;
    if (!total || input.advanceAmount > total) {
      throw new FnError('Advance cannot exceed the quotation total');
    }

    const order = await createPaymentOrderUniversal({
      amount: input.advanceAmount,
      receipt: `wedding_${input.weddingId}_advance`,
    });

    await ref.update({
      status: 'advance_pending',
      'advance.status': 'requested',
      'advance.amount': input.advanceAmount,
      'advance.razorpayOrderId': order.id,
      'advance.requestedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const rupees = (input.advanceAmount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      wedding.customerId,
      'Advance payment requested',
      `Please pay ₹${rupees} to confirm your wedding`,
      { type: 'advance_requested', weddingId: input.weddingId },
    );

    return {
      orderId: order.id,
      amount: input.advanceAmount,
      currency: 'INR',
    };
  },
  { schema: Schema, requireRole: 'admin' },
);
