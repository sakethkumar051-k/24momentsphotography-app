import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';

const Schema = z.object({
  weddingId: z.string().min(1),
  totalAmount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  travelAmount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
  notes: z.string().max(4000).default(''),
  eventPrices: z
    .array(
      z.object({
        eventId: z.string().min(1),
        price: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      }),
    )
    .max(32),
});

export const POST = defineFn(
  async (_ctx, input) => {
    const ref = adminDb.collection('weddings').doc(input.weddingId);
    const outcome = await adminDb.runTransaction(async transaction => {
      const snap = await transaction.get(ref);
      if (!snap.exists) throw new FnError('Wedding not found', 404);
      const wedding = snap.data()!;
      if (
        wedding.quotation?.status === 'accepted' ||
        !['inquiry', 'quotation_sent', 'rejected'].includes(wedding.status)
      ) {
        throw new FnError(
          `Cannot send quotation when wedding is ${wedding.status}`,
          409,
        );
      }
      // Freeze names and requested coverage in the sent version for later review.
      const travelAmount = input.travelAmount ?? 0;
      const sum = input.eventPrices.reduce((total, row) => total + row.price, travelAmount);
      if (!Number.isSafeInteger(sum) || sum <= 0 || sum !== input.totalAmount || new Set(input.eventPrices.map(row => row.eventId)).size !== input.eventPrices.length) throw new FnError('Check function prices and total before sending.', 400);
      const lineItems = await Promise.all(input.eventPrices.map(async row => {
        const event = await transaction.get(ref.collection('events').doc(row.eventId));
        if (!event.exists) throw new FnError('Check function prices and total before sending.', 400);
        const details = event.data()!;
        const name = details.customLabel || String(details.eventType || 'Function').replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
        const services = Object.entries(details.serviceRequirements ?? {}).filter(([, count]) => typeof count === 'number' && count > 0).map(([service, count]) => `${service} × ${count}`).join(' · ');
        const side = details.coverageSide ? ` · ${details.coverageSide} side` : '';
        return { label: `${name}${services ? ` — ${services}` : ''}${side}`, amount: row.price };
      }));

      if (travelAmount > 0) lineItems.push({label: 'Travel', amount: travelAmount});

      const nextVersion = (wedding.quotation?.version ?? 0) + 1;
      transaction.update(ref, {
        status: 'quotation_sent',
        'quotation.status': 'sent',
        'quotation.totalAmount': input.totalAmount,
        'quotation.lineItems': lineItems,
        'quotation.notes': input.notes,
        'quotation.sentAt': FieldValue.serverTimestamp(),
        'quotation.version': nextVersion,
        // A revised quote replaces the old price, so an earlier discount no longer applies.
        'quotation.discount': null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      for (const row of input.eventPrices) {
        transaction.update(ref.collection('events').doc(row.eventId), {
          quotedPrice: row.price,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      return { version: nextVersion, customerId: wedding.customerId as string };
    });
    await sendPushNotification(
      outcome.customerId,
      'Quotation ready',
      'Your wedding quotation is ready to review',
      { type: 'quotation_sent', weddingId: input.weddingId },
    );
    return { success: true, version: outcome.version };
  },
  { schema: Schema, requireRole: 'admin' },
);
