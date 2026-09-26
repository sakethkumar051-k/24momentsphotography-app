import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';

const fields = {
  track: z.enum(['album', 'diskDelivery']),
  trackingNumber: z.string().max(100),
};
const Schema = z.discriminatedUnion('target', [
  z.object({ target: z.literal('booking'), bookingId: z.string().min(1), ...fields }),
  z.object({
    target: z.literal('weddingEvent'),
    weddingId: z.string().min(1),
    eventId: z.string().min(1),
    ...fields,
  }),
]);

/** Tracking is editable independently of production stage and history. */
export const POST = defineFn(
  async (_ctx, input) => {
    const ref = input.target === 'booking'
      ? adminDb.collection('bookings').doc(input.bookingId)
      : adminDb.collection('weddings').doc(input.weddingId).collection('events').doc(input.eventId);
    const normalized = input.trackingNumber.trim() || null;
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Project or event not found', 404);
    const current = snap.data()?.[input.track]?.trackingNumber ?? null;
    if (current === normalized) return { success: true, changed: false };
    await ref.update({
      [`${input.track}.trackingNumber`]: normalized,
      [`${input.track}.updatedAt`]: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { success: true, changed: true };
  },
  { schema: Schema, requireRole: 'admin' },
);
