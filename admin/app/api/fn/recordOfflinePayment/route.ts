import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import { OFFLINE_METHOD_LABELS as METHOD_LABELS, OFFLINE_METHODS } from '@/lib/payment-methods';

const Schema = z.object({
  parentType: z.enum(['booking', 'wedding']),
  parentId: z.string().min(1),
  target: z.enum(['advance', 'balance', 'installment']),
  installmentId: z.string().min(1).optional(),
  amount: z.number().int().positive(),
  // Current clients send a UUID so an uncertain retry returns the first result.
  // Old clients may omit it; paid-state checks still prevent a second settlement.
  idempotencyKey: z.string().uuid().optional(),
  method: z.enum(OFFLINE_METHODS).default('cash'),
  reference: z.string().trim().max(80).optional().default(''),
  note: z.string().trim().max(500).optional().default(''),
  receivedAt: z.string().datetime().optional(),
});

/** Record a scheduled cash target and its ledger entry atomically. */
export const POST = defineFn(
  async (ctx, input) => {
    if (input.target === 'installment' && !input.installmentId) {
      throw new FnError('Choose which installment this payment settles');
    }
    const collectionName = input.parentType === 'booking' ? 'bookings' : 'weddings';
    const parentRef = adminDb.collection(collectionName).doc(input.parentId);
    const paymentRef = input.idempotencyKey
      ? adminDb.collection('payments').doc(`offline_${input.idempotencyKey}`)
      : adminDb.collection('payments').doc();
    const installmentRef = input.installmentId
      ? adminDb.collection('installments').doc(input.installmentId)
      : null;
    const requestFingerprint = JSON.stringify({
      uid: ctx.uid,
      parentType: input.parentType,
      parentId: input.parentId,
      target: input.target,
      installmentId: input.installmentId ?? null,
      amount: input.amount,
      method: input.method,
      reference: input.reference,
      note: input.note,
      receivedAt: input.receivedAt ?? null,
    });
    const receivedAt = input.receivedAt ? new Date(input.receivedAt) : new Date();

    const outcome = await adminDb.runTransaction(async (tx) => {
      // Firestore transactions must finish all reads before any write.
      const prior = await tx.get(paymentRef);
      if (prior.exists) {
        if (prior.data()?.requestFingerprint !== requestFingerprint) {
          throw new FnError('This cash request key was used for different details', 409);
        }
        return { alreadyRecorded: true, customerId: null as string | null };
      }
      const parentSnap = await tx.get(parentRef);
      if (!parentSnap.exists) {
        throw new FnError(input.parentType === 'booking' ? 'Booking not found' : 'Wedding not found', 404);
      }
      const parent = parentSnap.data()!;
      if (['cancelled', 'declined'].includes(parent.status)) {
        throw new FnError('This job is cancelled or declined. Review its cancellation settlement with the studio.', 409);
      }
      if (input.parentType === 'booking' && parent.paymentStatus === 'paid') {
        throw new FnError('This booking is already fully paid', 409);
      }
      const installmentSnap = installmentRef && input.target === 'installment'
        ? await tx.get(installmentRef)
        : null;
      const bookingInstallments = input.target === 'balance' && input.parentType === 'booking'
        ? await tx.get(adminDb.collection('installments').where('bookingId', '==', input.parentId))
        : null;

      if (input.target === 'advance') {
        if (parent.advance?.status === 'paid') {
          throw new FnError('The advance is already marked paid', 409);
        }
        const due = parent.advance?.amount;
        if (!Number.isSafeInteger(due) || due <= 0) {
          throw new FnError('Set an advance amount before recording cash');
        }
        if (input.amount !== due) {
          throw new FnError('Cash amount must match the advance due');
        }
        tx.update(parentRef, {
          status: input.parentType === 'booking'
            ? parent.status === 'pending' ? 'confirmed' : parent.status
            : 'active',
          'advance.status': 'paid',
          'advance.paidAmount': input.amount,
          'advance.paidAt': receivedAt,
          'advance.offlineMethod': input.method,
          'advance.offlineReference': input.reference || null,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else if (input.target === 'installment') {
        if (!installmentSnap?.exists || !installmentRef) {
          throw new FnError('Installment not found', 404);
        }
        const installment = installmentSnap.data()!;
        if (installment.status === 'paid') {
          throw new FnError('That installment is already marked paid', 409);
        }
        const belongs = input.parentType === 'booking'
          ? installment.bookingId === input.parentId
          : installment.weddingId === input.parentId;
        if (!belongs) {
          throw new FnError('That installment belongs to a different record', 409);
        }
        if (!Number.isSafeInteger(installment.amount) || input.amount !== installment.amount) {
          throw new FnError('Cash amount must match this part payment');
        }
        tx.update(installmentRef, {
          status: 'paid',
          paidAt: receivedAt,
          offlineMethod: input.method,
          offlineReference: input.reference || null,
        });
        tx.update(parentRef, {
          paidInstallmentsCount: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        if (input.parentType !== 'booking') {
          throw new FnError('Weddings are settled through the advance and installments');
        }
        if (parent.paymentStatus === 'paid') {
          throw new FnError('This booking is already marked paid', 409);
        }
        const total = parent.quotation?.totalAmount ?? parent.price;
        const advancePaid = parent.advance?.status === 'paid'
          ? (parent.advance?.paidAmount ?? parent.advance?.amount ?? 0) : 0;
        const installmentsPaid = bookingInstallments?.docs
          .filter((doc) => doc.data().status === 'paid')
          .reduce((sum, doc) => sum + (doc.data().amount ?? 0), 0) ?? 0;
        if (bookingInstallments?.docs.some(doc => ['requested', 'pending'].includes(doc.data().status))) {
          throw new FnError('Record the scheduled installments before settling the remaining balance', 409);
        }
        const due = total - advancePaid - installmentsPaid;
        if (!Number.isSafeInteger(total) || total <= 0 || !Number.isSafeInteger(due) || due <= 0) {
          throw new FnError('No quoted balance is due on this booking');
        }
        if (input.amount !== due) {
          throw new FnError('Cash amount must match the outstanding balance');
        }
        tx.update(parentRef, {
          paymentStatus: 'paid',
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      tx.create(paymentRef, {
        bookingId: input.parentType === 'booking' ? input.parentId : null,
        weddingId: input.parentType === 'wedding' ? input.parentId : null,
        parentType: input.parentType,
        parentId: input.parentId,
        customerId: parent.customerId ?? null,
        amount: input.amount,
        currency: 'INR',
        source: 'offline',
        gateway: input.method ?? 'cash',
        offlineMethod: input.method,
        offlineReference: input.reference || null,
        target: input.target,
        installmentId: input.installmentId ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        requestFingerprint,
        razorpayOrderId: null,
        razorpayPaymentId: null,
        razorpaySignature: null,
        status: 'paid',
        failureReason: null,
        note: input.note || '',
        recordedByUid: ctx.uid,
        createdAt: FieldValue.serverTimestamp(),
        paidAt: receivedAt,
      });
      return { alreadyRecorded: false, customerId: (parent.customerId ?? null) as string | null };
    });

    // A notification must not turn a committed payment into a retryable error.
    if (!outcome.alreadyRecorded && outcome.customerId) {
      try {
        const rupees = (input.amount / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '');
        await sendPushNotification(
          outcome.customerId,
          'Payment received',
          `We received ₹${rupees} by ${METHOD_LABELS[input.method ?? 'cash']}. Thank you.`,
          {
            type: 'payment_confirmed',
            ...(input.parentType === 'booking'
              ? { bookingId: input.parentId }
              : { weddingId: input.parentId }),
          },
        );
      } catch (error) {
        console.error('Cash recorded but customer notification failed', error);
      }
    }
    return { success: true, amount: input.amount, method: input.method, alreadyRecorded: outcome.alreadyRecorded };
  },
  { schema: Schema, requireRole: 'admin' },
);
