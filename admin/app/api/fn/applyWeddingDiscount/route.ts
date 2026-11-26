import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import {
  computeDiscount,
} from '@/lib/payment-math';

/**
 * Apply (or update) a discount on a wedding quotation.
 * Mirrors applyBookingDiscount with wedding-shaped fields.
 */
const Schema = z
  .object({
    weddingId: z.string().min(1),
    amountPaise: z.number().int().min(0).optional(),
    percent: z.number().min(0).max(100).optional(),
    reason: z.string().min(2).max(280),
  })
  .refine((d) => d.amountPaise !== undefined || d.percent !== undefined, {
    message: 'Either amountPaise or percent must be provided',
  });

export const POST = defineFn(
  async (ctx, input) => {
    const ref = adminDb.collection('weddings').doc(input.weddingId);
    const outcome = await adminDb.runTransaction(async transaction => {
    const snap = await transaction.get(ref);
    if (!snap.exists) throw new FnError('Wedding not found', 404);
    const wedding = snap.data()!;

    if (wedding.status === 'delivered' || wedding.status === 'completed') {
      throw new FnError(
        'Wedding already delivered; cannot apply discount',
        409,
      );
    }

    // "Update discount" replaces the current discount instead of stacking a
    // second one on the already-discounted total.
    const currentDiscount = wedding.quotation?.discount?.amountPaise;
    const preDiscount: number = (wedding.quotation?.totalAmount ?? 0) +
      (Number.isSafeInteger(currentDiscount) && currentDiscount > 0 ? currentDiscount : 0);
    const result = computeDiscount({
      preTotalPaise: preDiscount,
      amountPaise: input.amountPaise,
      percent: input.percent,
    });
    if (!result.ok) {
      const messages: Record<typeof result.reason, [string, number]> = {
        no_quotation: ['Send a quotation before applying a discount', 409],
        no_amount: ['Either amountPaise or percent must be provided', 400],
        negative: ['Discount cannot be negative', 400],
        exceeds_total: ['Discount cannot exceed the quotation total', 400],
      };
      const [msg, code] = messages[result.reason];
      throw new FnError(msg, code);
    }
    const { discountPaise: discountAmount, newTotalPaise: newTotal } = result;

    const installments = await transaction.get(adminDb.collection('installments').where('weddingId', '==', input.weddingId));
    const advance = wedding.advance;
    const scheduledAdvance = advance?.status === 'paid' ? (advance.paidAmount ?? advance.amount ?? 0)
      : ['requested', 'pending'].includes(advance?.status) ? (advance.amount ?? 0) : 0;
    const scheduled = installments.docs.reduce((sum, doc) => {
      const installment = doc.data();
      return ['paid', 'requested', 'pending'].includes(installment.status) ? sum + (installment.amount ?? 0) : sum;
    }, scheduledAdvance);
    if (newTotal < scheduled) {
      throw new FnError('Discount would make the new total smaller than payments already paid or scheduled. Settle or revise the payment schedule before applying this discount.', 409);
    }

    const auditEntry = {
      amountPaise: discountAmount,
      percent: input.percent ?? null,
      preTotal: preDiscount,
      newTotal,
      reason: input.reason,
      appliedBy: ctx.uid,
      appliedAt: Timestamp.now(),
    };

    transaction.update(ref,{
      'quotation.discount': {
        amountPaise: discountAmount,
        reason: input.reason,
        appliedBy: ctx.uid,
        appliedAt: FieldValue.serverTimestamp(),
      },
      'quotation.totalAmount': newTotal,
      'quotation.discounts': FieldValue.arrayUnion(auditEntry),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { customerId: wedding.customerId, preDiscount, discountAmount, newTotal };
    });
    const { preDiscount, discountAmount, newTotal } = outcome;

    const rupees = (newTotal / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '');
    await sendPushNotification(
      outcome.customerId,
      'Discount applied',
      `Your wedding package total is now ₹${rupees}. Reason: ${input.reason}`,
      { type: 'discount_applied', weddingId: input.weddingId },
    );

    return {
      preTotal: preDiscount,
      discountAmount,
      newTotal,
    };
  },
  { schema: Schema, requireRole: 'admin' },
);
