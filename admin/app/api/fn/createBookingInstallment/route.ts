import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';

const Schema = z.object({
  bookingId: z.string().min(1),
  amount: z.number().int().positive().safe(),
  installmentNumber: z.number().int().positive().safe(),
  dueDate: z.string().refine(value => value.trim().length > 0 && Number.isFinite(Date.parse(value)), 'Choose a valid due date').optional(),
});

export const POST = defineFn(
  async (_ctx, input) => {
    const ref = adminDb.collection('bookings').doc(input.bookingId);
    const installmentRef = adminDb.collection('installments').doc();
    const dueDate = input.dueDate ? Timestamp.fromDate(new Date(input.dueDate)) : null;
    const customerId = await adminDb.runTransaction(async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) throw new FnError('Booking not found', 404);
      const parent = snapshot.data()!;
      if (parent.paymentStatus === 'paid') throw new FnError('Booking is already fully paid', 409);
      if (parent.status === 'cancelled') throw new FnError('Cannot add installments to a cancelled booking', 409);
      if (parent.advance?.status !== 'paid') throw new FnError('Record the cash advance before installments can be added', 409);
      const total = parent.quotation?.totalAmount ?? parent.price;
      if (!Number.isSafeInteger(total) || total <= 0) throw new FnError('Booking has no valid quotation total set', 409);
      const advancePaid = parent.advance?.status === 'paid'
        ? (parent.advance.paidAmount ?? parent.advance.amount ?? 0) : 0;
      const installments = await transaction.get(adminDb.collection('installments').where('bookingId', '==', input.bookingId));
      if (installments.docs.some(doc => doc.data().installmentNumber === input.installmentNumber)) {
        throw new FnError('This installment number already exists. Refresh the payment schedule before adding another.', 409);
      }
      const scheduled = installments.docs.reduce((sum, doc) => {
        const installment = doc.data();
        return ['paid', 'requested', 'pending'].includes(installment.status) ? sum + (installment.amount ?? 0) : sum;
      }, 0);
      const balanceLeft = Math.max(0, total - advancePaid - scheduled);
      if (input.amount > balanceLeft) {
        throw new FnError(
          `Amount exceeds remaining balance (₹${(balanceLeft / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '')} left after advance, paid and pending installments)`, 409,
        );
      }
      transaction.create(installmentRef, {
        bookingId: input.bookingId, parentType: 'booking', parentId: input.bookingId,
        installmentNumber: input.installmentNumber, amount: input.amount, dueDate,
        status: 'requested', razorpayOrderId: null, razorpayPaymentId: null,
        paidAt: null, createdAt: FieldValue.serverTimestamp(),
      });
      // This parent write serializes concurrent schedule/discount/cash mutations.
      transaction.update(ref, { totalInstallments: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
      return parent.customerId as string;
    });
    const rupees = (input.amount / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '');
    await sendPushNotification(customerId, `Installment ${input.installmentNumber} is due`, `₹${rupees} is due by cash or UPI.`, {
      type: 'installment_requested', bookingId: input.bookingId, installmentId: installmentRef.id,
    });
    return { installmentId: installmentRef.id };
  },
  { schema: Schema, requireRole: 'admin' },
);
