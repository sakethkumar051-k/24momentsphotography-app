import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';

const Schema = z.object({
  weddingId: z.string().min(1),
  advanceAmount: z.number().int().positive(),
});

export const POST = defineFn(
  async (_ctx, input) => {
    const ref = adminDb.collection('weddings').doc(input.weddingId);
    const customerId = await adminDb.runTransaction(async transaction => {
    const snap = await transaction.get(ref);
    if (!snap.exists) throw new FnError('Wedding not found', 404);
    const wedding = snap.data()!;
    if (wedding.status !== 'quotation_accepted') {
      throw new FnError('Quotation must be accepted first', 409);
    }
    const total = wedding.quotation?.totalAmount;
    if (!total || input.advanceAmount > total) {
      throw new FnError('Advance cannot exceed the quotation total');
    }

    transaction.update(ref,{
      status: 'advance_pending',
      'advance.status': 'requested',
      'advance.amount': input.advanceAmount,
      'advance.razorpayOrderId': null,
      'advance.requestedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return wedding.customerId as string;
    });

    const rupees = (input.advanceAmount / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '');
    await sendPushNotification(
      customerId,
      'Cash advance due',
      `Please pay ₹${rupees} by cash or UPI to confirm your wedding.`,
      { type: 'advance_requested', weddingId: input.weddingId },
    );

    return {
      amount: input.advanceAmount,
      currency: 'INR',
    };
  },
  { schema: Schema, requireRole: 'admin' },
);
