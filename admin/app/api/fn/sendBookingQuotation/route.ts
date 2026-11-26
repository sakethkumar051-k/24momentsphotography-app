import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';

const lineItemSchema = z.object({
  label: z.string().min(1).max(120),
  amount: z.number().int().nonnegative(),
});

const Schema = z.object({
  bookingId: z.string().min(1),
  lineItems: z.array(lineItemSchema).min(1).max(32),
  notes: z.string().max(4000).default(''),
});

export const POST = defineFn(
  async (_ctx, input) => {
    const totalAmount = input.lineItems.reduce(
      (sum, li) => sum + li.amount,
      0,
    );

    const ref = adminDb.collection('bookings').doc(input.bookingId);
    const outcome = await adminDb.runTransaction(async transaction => {
    const snap = await transaction.get(ref);
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;
    const status = booking.quotation?.status ?? 'draft';
    if (
      status !== 'draft' &&
      status !== 'sent' &&
      status !== 'rejected' &&
      status !== 'revised'
    ) {
      throw new FnError(`Cannot send quotation when status is ${status}`, 409);
    }

    const nextVersion = (booking.quotation?.version ?? 0) + 1;

    transaction.update(ref, {
      'quotation.status': 'sent',
      'quotation.totalAmount': totalAmount,
      'quotation.lineItems': input.lineItems,
      'quotation.notes': input.notes,
      'quotation.version': nextVersion,
      'quotation.sentAt': FieldValue.serverTimestamp(),
      'quotation.acceptedAt': null,
      // A revised quote replaces the old price, so an earlier discount no longer applies.
      'quotation.discount': null,
      price: totalAmount,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { customerId: booking.customerId, nextVersion };
    });

    await sendPushNotification(
      outcome.customerId,
      'Quotation ready',
      'Your booking quotation is ready to review',
      { type: 'quotation_sent', bookingId: input.bookingId },
    );

    return { success: true, version: outcome.nextVersion, totalAmount };
  },
  { schema: Schema, requireRole: 'admin' },
);
