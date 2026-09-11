import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import { OFFLINE_METHOD_LABELS as METHOD_LABELS } from '@/lib/payment-methods';

const Schema = z.object({
  parentType: z.enum(['booking', 'wedding']),
  parentId: z.string().min(1),
  target: z.enum(['advance', 'balance', 'installment']),
  installmentId: z.string().min(1).optional(),
  amount: z.number().int().positive(),
  // Cash-only: a one-member enum tuple does not type-check as z.enum().
  method: z.literal('cash').default('cash'),
  reference: z.string().trim().max(80).optional().default(''),
  note: z.string().trim().max(500).optional().default(''),
  receivedAt: z.string().datetime().optional(),
});

/**
 * Record cash received at the studio or venue. This is the only way money
 * is marked paid — there is no online checkout.
 */
export const POST = defineFn(
  async (ctx, input) => {
    if (input.target === 'installment' && !input.installmentId) {
      throw new FnError('Choose which installment this payment settles');
    }

    const collectionName =
      input.parentType === 'booking' ? 'bookings' : 'weddings';
    const parentRef = adminDb.collection(collectionName).doc(input.parentId);
    const parentSnap = await parentRef.get();
    if (!parentSnap.exists) {
      throw new FnError(
        input.parentType === 'booking' ? 'Booking not found' : 'Wedding not found',
        404,
      );
    }
    const parent = parentSnap.data()!;
    const receivedAt = input.receivedAt ? new Date(input.receivedAt) : new Date();
    const method = input.method ?? 'cash';
    const methodLabel = METHOD_LABELS[method];
    const rupees = (input.amount / 100).toLocaleString('en-IN');

    if (input.target === 'advance') {
      if (parent.advance?.status === 'paid') {
        throw new FnError('The advance is already marked paid', 409);
      }
      await parentRef.update({
        status:
          input.parentType === 'booking'
            ? parent.status === 'pending'
              ? 'confirmed'
              : parent.status
            : 'active',
        'advance.status': 'paid',
        'advance.amount': parent.advance?.amount ?? input.amount,
        'advance.paidAmount': input.amount,
        'advance.paidAt': receivedAt,
        'advance.offlineMethod': input.method,
        'advance.offlineReference': input.reference || null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else if (input.target === 'installment') {
      const instRef = adminDb
        .collection('installments')
        .doc(input.installmentId!);
      const instSnap = await instRef.get();
      if (!instSnap.exists) throw new FnError('Installment not found', 404);
      const inst = instSnap.data()!;
      if (inst.status === 'paid') {
        throw new FnError('That installment is already marked paid', 409);
      }
      const belongs =
        input.parentType === 'booking'
          ? inst.bookingId === input.parentId
          : inst.weddingId === input.parentId;
      if (!belongs) {
        throw new FnError('That installment belongs to a different record', 409);
      }

      await instRef.update({
        status: 'paid',
        paidAt: receivedAt,
        offlineMethod: input.method,
        offlineReference: input.reference || null,
      });
      await parentRef.update({
        paidInstallmentsCount: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      if (input.parentType !== 'booking') {
        throw new FnError(
          'Weddings are settled through the advance and installments',
        );
      }
      if (parent.paymentStatus === 'paid') {
        throw new FnError('This booking is already marked paid', 409);
      }
      await parentRef.update({
        paymentStatus: 'paid',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    await adminDb.collection('payments').add({
      bookingId: input.parentType === 'booking' ? input.parentId : null,
      weddingId: input.parentType === 'wedding' ? input.parentId : null,
      parentType: input.parentType,
      parentId: input.parentId,
      customerId: parent.customerId ?? null,
      amount: input.amount,
      currency: 'INR',
      source: 'offline',
      gateway: 'cash',
      offlineMethod: input.method,
      offlineReference: input.reference || null,
      target: input.target,
      installmentId: input.installmentId ?? null,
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

    if (parent.customerId) {
      await sendPushNotification(
        parent.customerId,
        'Cash received',
        `We received ₹${rupees} in ${methodLabel.toLowerCase()}. Thank you.`,
        {
          type: 'payment_confirmed',
          ...(input.parentType === 'booking'
            ? { bookingId: input.parentId }
            : { weddingId: input.parentId }),
        },
      );
    }

    return { success: true, amount: input.amount, method: input.method };
  },
  { schema: Schema, requireRole: 'admin' },
);
