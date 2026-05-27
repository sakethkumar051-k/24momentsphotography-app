import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import { createPaymentOrderUniversal } from '@/lib/payment-gateway';

const Schema = z.object({
  weddingId: z.string().min(1),
  amount: z.number().int().positive(),
  installmentNumber: z.number().int().positive(),
  dueDate: z.string().optional(),
});

export const POST = defineFn(
  async (_ctx, input) => {
    const ref = adminDb.collection('weddings').doc(input.weddingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Wedding not found', 404);
    const wedding = snap.data()!;
    if (wedding.status !== 'active') {
      throw new FnError(
        'Can only add installments once the wedding is active',
        409,
      );
    }

    const installmentRef = adminDb.collection('installments').doc();
    const order = await createPaymentOrderUniversal({
      amount: input.amount,
      receipt: `installment_${installmentRef.id}`,
    });

    await installmentRef.set({
      weddingId: input.weddingId,
      parentType: 'wedding',
      parentId: input.weddingId,
      installmentNumber: input.installmentNumber,
      amount: input.amount,
      dueDate: input.dueDate
        ? Timestamp.fromDate(new Date(input.dueDate))
        : null,
      status: 'requested',
      razorpayOrderId: order.id,
      razorpayPaymentId: null,
      paidAt: null,
      createdAt: FieldValue.serverTimestamp(),
    });

    await ref.update({
      totalInstallments: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const rupees = (input.amount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      wedding.customerId,
      `Installment ${input.installmentNumber} requested`,
      `₹${rupees} is now due`,
      {
        type: 'installment_requested',
        weddingId: input.weddingId,
        installmentId: installmentRef.id,
      },
    );

    return { installmentId: installmentRef.id, orderId: order.id };
  },
  { schema: Schema, requireRole: 'admin' },
);
