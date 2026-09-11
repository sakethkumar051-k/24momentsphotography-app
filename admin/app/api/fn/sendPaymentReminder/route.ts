import { z } from 'zod';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';

const Schema = z.object({
  parentType: z.enum(['booking', 'wedding']),
  parentId: z.string().min(1),
});

/**
 * Nudges the customer about whatever money is currently outstanding. Picks the
 * single most relevant obligation so the message is unambiguous — telling a
 * customer "you owe three things" reliably produces zero payments.
 */
export const POST = defineFn(
  async (_ctx, input) => {
    const collectionName =
      input.parentType === 'booking' ? 'bookings' : 'weddings';
    const ref = adminDb.collection(collectionName).doc(input.parentId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Record not found', 404);
    const parent = snap.data()!;
    if (!parent.customerId) {
      throw new FnError('This record has no customer attached', 409);
    }

    const rupees = (paise: number) => (paise / 100).toLocaleString('en-IN');
    const idField: Record<string, string> =
      input.parentType === 'booking'
        ? { bookingId: input.parentId }
        : { weddingId: input.parentId };

    if (parent.quotation?.status === 'sent') {
      await sendPushNotification(
        parent.customerId,
        'Your price is waiting for you',
        'Open the app to see your price and accept it. Nothing is charged yet.',
        { type: 'quotation_sent', ...idField },
      );
      return { success: true, reminded: 'quotation' };
    }

    if (parent.advance?.status === 'requested' && parent.advance?.amount) {
      await sendPushNotification(
        parent.customerId,
        'Cash advance is due',
        `Please pay ₹${rupees(parent.advance.amount)} in cash at the studio to hold your dates.`,
        { type: 'advance_requested', ...idField },
      );
      return { success: true, reminded: 'advance' };
    }

    const instSnap = await adminDb
      .collection('installments')
      .where(
        input.parentType === 'booking' ? 'bookingId' : 'weddingId',
        '==',
        input.parentId,
      )
      .where('status', '==', 'requested')
      .orderBy('installmentNumber', 'asc')
      .limit(1)
      .get();

    if (!instSnap.empty) {
      const inst = instSnap.docs[0].data();
      await sendPushNotification(
        parent.customerId,
        'A part payment is due',
        `Please pay ₹${rupees(inst.amount ?? 0)} in cash at the studio for part payment ${inst.installmentNumber ?? ''}.`,
        { type: 'installment_requested', ...idField },
      );
      return { success: true, reminded: 'installment' };
    }

    if (
      input.parentType === 'booking' &&
      parent.paymentStatus === 'requested' &&
      parent.price
    ) {
      await sendPushNotification(
        parent.customerId,
        'Cash is due',
        `Please pay ₹${rupees(parent.price)} in cash at the studio to complete your booking.`,
        { type: 'payment_request', ...idField },
      );
      return { success: true, reminded: 'balance' };
    }

    throw new FnError('Nothing is outstanding — no reminder sent', 409);
  },
  { schema: Schema, requireRole: 'admin' },
);
