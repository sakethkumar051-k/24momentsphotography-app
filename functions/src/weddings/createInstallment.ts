import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const inputSchema = z.object({
  weddingId: z.string().min(1),
  amount: z.number().int().positive().safe(),
  installmentNumber: z.number().int().positive().safe(),
  dueDate: z.string().refine(value => value.trim().length > 0 && Number.isFinite(Date.parse(value)), 'Choose a valid due date').optional(),
});

export const createInstallment = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }

    const callerDoc = await db
      .collection('users')
      .doc(request.auth.uid)
      .get();
    if (callerDoc.data()?.role !== 'admin') {
      throw new HttpsError('permission-denied', 'Admin only');
    }

    let input: z.infer<typeof inputSchema>;
    try {
      input = inputSchema.parse(request.data);
    } catch {
      throw new HttpsError('invalid-argument', 'Invalid input');
    }

    const ref = db.collection('weddings').doc(input.weddingId);
    const installmentRef = db.collection('installments').doc();
    const dueDate = input.dueDate ? Timestamp.fromDate(new Date(input.dueDate)) : null;
    const customerId = await db.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw new HttpsError('not-found', 'Wedding not found');
      const parent = snapshot.data()!;
      if (!['active', 'completed', 'delivered'].includes(parent.status)) throw new HttpsError('failed-precondition', 'Can only add installments once the wedding is active');
      const total = parent.quotation?.totalAmount ?? parent.price;
      if (!Number.isSafeInteger(total) || total <= 0) throw new HttpsError('failed-precondition', 'Wedding has no valid quotation total set');
      const advancePaid = parent.advance?.status === 'paid'
        ? (parent.advance.paidAmount ?? parent.advance.amount ?? 0) : 0;
      const installments = await transaction.get(db.collection('installments').where('weddingId', '==', input.weddingId));
      if (installments.docs.some(doc => doc.data().installmentNumber === input.installmentNumber)) {
        throw new HttpsError('failed-precondition', 'This installment number already exists. Refresh the payment schedule before adding another.');
      }
      const scheduled = installments.docs.reduce((sum, doc) => {
        const installment = doc.data();
        return ['paid', 'requested', 'pending'].includes(installment.status) ? sum + (installment.amount ?? 0) : sum;
      }, 0);
      const balanceLeft = Math.max(0, total - advancePaid - scheduled);
      if (input.amount > balanceLeft) {
        throw new HttpsError('failed-precondition',
          `Amount exceeds remaining balance (₹${(balanceLeft / 100).toLocaleString('en-IN')} left after advance, paid and pending installments)`,
        );
      }
      transaction.create(installmentRef, {
        weddingId: input.weddingId, parentType: 'wedding', parentId: input.weddingId,
        installmentNumber: input.installmentNumber, amount: input.amount, dueDate,
        status: 'requested', razorpayOrderId: null, razorpayPaymentId: null,
        paidAt: null, createdAt: FieldValue.serverTimestamp(),
      });
      // This parent write serializes concurrent schedule/discount/cash mutations.
      transaction.update(ref, { totalInstallments: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
      return parent.customerId as string;
    });
    const rupees = (input.amount / 100).toLocaleString('en-IN');
    await sendPushNotification(customerId, `Installment ${input.installmentNumber} is due`, `₹${rupees} is due in cash at the studio.`, {
      type: 'installment_requested', weddingId: input.weddingId, installmentId: installmentRef.id,
    });
    return { installmentId: installmentRef.id };
  },
);
