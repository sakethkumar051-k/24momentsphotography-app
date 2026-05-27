import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import { createPaymentOrderUniversal } from '@/lib/payment-gateway';

const Schema = z.object({
  bookingId: z.string().min(1),
  amount: z.number().int().positive(),
  installmentNumber: z.number().int().positive(),
  dueDate: z.string().optional(),
});

export const POST = defineFn(
  async (_ctx, input) => {
    const ref = adminDb.collection('bookings').doc(input.bookingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;
    if (booking.advance?.status !== 'paid') {
      throw new FnError(
        'Customer must pay the advance before installments can be added',
        409,
      );
    }
    if (input.amount <= 0) {
      throw new FnError('Amount must be positive');
    }
    const total = booking.price ?? booking.quotation?.totalAmount ?? 0;
    const advancePaid = booking.advance?.paidAmount ?? 0;
    const installmentsSnap = await adminDb
      .collection('installments')
      .where('bookingId', '==', input.bookingId)
      .get();
    const installmentsPaid = installmentsSnap.docs
      .map((d) => d.data() as { amount: number; status: string })
      .filter((d) => d.status === 'paid')
      .reduce((sum, d) => sum + (d.amount ?? 0), 0);
    const installmentsPending = installmentsSnap.docs
      .map((d) => d.data() as { amount: number; status: string })
      .filter((d) => d.status === 'requested' || d.status === 'pending')
      .reduce((sum, d) => sum + (d.amount ?? 0), 0);
    const balanceLeft =
      total - advancePaid - installmentsPaid - installmentsPending;
    if (input.amount > balanceLeft) {
      throw new FnError(
        `Amount exceeds remaining balance (₹${balanceLeft / 100})`,
      );
    }

    const installmentRef = adminDb.collection('installments').doc();
    const order = await createPaymentOrderUniversal({
      amount: input.amount,
      receipt: `binst_${installmentRef.id}`.slice(0, 40),
    });

    await installmentRef.set({
      bookingId: input.bookingId,
      parentType: 'booking',
      parentId: input.bookingId,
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
      booking.customerId,
      `Installment ${input.installmentNumber} requested`,
      `₹${rupees} is now due`,
      {
        type: 'installment_requested',
        bookingId: input.bookingId,
        installmentId: installmentRef.id,
      },
    );

    return { installmentId: installmentRef.id, orderId: order.id };
  },
  { schema: Schema, requireRole: 'admin' },
);
