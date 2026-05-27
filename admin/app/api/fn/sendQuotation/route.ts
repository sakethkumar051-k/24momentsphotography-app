import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';

const Schema = z.object({
  weddingId: z.string().min(1),
  totalAmount: z.number().int().nonnegative(),
  notes: z.string().max(4000).default(''),
  eventPrices: z
    .array(
      z.object({
        eventId: z.string().min(1),
        price: z.number().int().nonnegative(),
      }),
    )
    .max(32),
});

export const POST = defineFn(
  async (_ctx, input) => {
    const ref = adminDb.collection('weddings').doc(input.weddingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Wedding not found', 404);
    const wedding = snap.data()!;
    if (
      wedding.status !== 'inquiry' &&
      wedding.status !== 'quotation_sent' &&
      wedding.status !== 'rejected'
    ) {
      throw new FnError(
        `Cannot send quotation when wedding is ${wedding.status}`,
        409,
      );
    }
    const nextVersion = (wedding.quotation?.version ?? 0) + 1;
    const batch = adminDb.batch();
    batch.update(ref, {
      status: 'quotation_sent',
      'quotation.status': 'sent',
      'quotation.totalAmount': input.totalAmount,
      'quotation.notes': input.notes,
      'quotation.sentAt': FieldValue.serverTimestamp(),
      'quotation.version': nextVersion,
      updatedAt: FieldValue.serverTimestamp(),
    });
    for (const row of input.eventPrices) {
      batch.update(ref.collection('events').doc(row.eventId), {
        quotedPrice: row.price,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
    await sendPushNotification(
      wedding.customerId,
      'Quotation ready',
      'Your wedding quotation is ready to review',
      { type: 'quotation_sent', weddingId: input.weddingId },
    );
    return { success: true, version: nextVersion };
  },
  { schema: Schema, requireRole: 'admin' },
);
