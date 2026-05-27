import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import {
  computeDiscount,
  discountConsistentWithAdvance,
} from '@/lib/payment-math';

/**
 * Apply (or update) a discount on a booking's quotation.
 *
 * Allowed any time before the balance payment is paid. Recomputes
 * `quotation.totalAmount` and `price` so all downstream payment logic
 * (advance %, balance, installments) uses the discounted total.
 *
 * Audit trail kept in `quotation.discounts[]` for full history.
 */
const Schema = z
  .object({
    bookingId: z.string().min(1),
    /** Discount expressed as a flat amount in paise. */
    amountPaise: z.number().int().min(0).optional(),
    /** Or as a percentage of the current pre-discount total. */
    percent: z.number().min(0).max(100).optional(),
    /** Why the discount is being applied. Required for audit. */
    reason: z.string().min(2).max(280),
  })
  .refine((d) => d.amountPaise !== undefined || d.percent !== undefined, {
    message: 'Either amountPaise or percent must be provided',
  });

export const POST = defineFn(
  async (ctx, input) => {
    const ref = adminDb.collection('bookings').doc(input.bookingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;

    // Reject if balance already collected
    if (booking.paymentStatus === 'paid') {
      throw new FnError('Booking is already fully paid; cannot discount', 409);
    }

    // Pre-discount total — must come from the quotation
    const preDiscount: number = booking.quotation?.totalAmount ?? 0;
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

    const advancePaid: number =
      booking.advance?.status === 'paid'
        ? booking.advance.paidAmount ?? 0
        : 0;
    if (!discountConsistentWithAdvance(newTotal, advancePaid)) {
      throw new FnError(
        'Discount would make the new total smaller than the advance already paid. Refund the advance first or apply a smaller discount.',
        409,
      );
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

    await ref.update({
      'quotation.discount': {
        amountPaise: discountAmount,
        reason: input.reason,
        appliedBy: ctx.uid,
        appliedAt: FieldValue.serverTimestamp(),
      },
      'quotation.totalAmount': newTotal,
      'quotation.discounts': FieldValue.arrayUnion(auditEntry),
      // `price` mirrors quotation.totalAmount for the legacy single-price flow
      price: newTotal,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const rupees = (newTotal / 100).toLocaleString('en-IN');
    await sendPushNotification(
      booking.customerId,
      'Discount applied',
      `Your booking total is now ₹${rupees}. Reason: ${input.reason}`,
      { type: 'discount_applied', bookingId: input.bookingId },
    );

    return {
      preTotal: preDiscount,
      discountAmount,
      newTotal,
    };
  },
  { schema: Schema, requireRole: 'admin' },
);
