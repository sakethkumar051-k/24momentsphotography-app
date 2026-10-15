import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { enqueueNotifications, pendingNotifications, deliverStoredNotifications } from '@/lib/transaction-notifications';

const Schema = z.object({
  deliveryId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  released: z.boolean(),
});

export const POST = defineFn(async (_ctx, input) => {
  const ref = adminDb.collection('deliveries').doc(input.deliveryId);
  const outcome = await adminDb.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new FnError('Delivery not found', 404);
    const delivery = snapshot.data()!;
    const bookingId = delivery.bookingId as string | undefined;
    const weddingId = delivery.weddingId as string | undefined;
    if (!bookingId && !weddingId) throw new FnError('Delivery has no linked job', 409);
    const parentRef = adminDb.collection(bookingId ? 'bookings' : 'weddings').doc(bookingId || weddingId!);
    const parent = await tx.get(parentRef);
    if (!parent.exists) throw new FnError('Linked job not found', 404);
    if (input.released && !delivery.photoUrls?.length && !delivery.videoUrls?.length) {
      throw new FnError('Upload media before releasing this delivery', 409);
    }
    const changed = (delivery.released === true) !== input.released;
    const revision = (delivery.releaseRevision || 0) + (changed && input.released ? 1 : 0);
    const sourceKey = `delivery_${input.deliveryId}_${revision}`;
    const customerId = parent.data()?.customerId as string | undefined;
    const events = changed && input.released && customerId
      ? await enqueueNotifications(tx, sourceKey, [{
        id: sourceKey, userId: customerId, title: 'Your photos are ready', body: 'Your studio delivery is ready to view and download',
        data: { type: 'photos_ready', deliveryId: input.deliveryId,
          ...(bookingId ? { bookingId } : {}), ...(weddingId ? { weddingId } : {}),
          ...(delivery.weddingEventId ? { eventId: String(delivery.weddingEventId) } : {}),
        },
      }]) : await pendingNotifications(tx, sourceKey);
    if (!input.released) {
      for (const event of events) tx.update(adminDb.collection('notifications').doc(event.id), { pushStatus: 'cancelled' });
    }
    if (changed) tx.update(ref, { released: input.released, releaseRevision: revision, releasedAt: input.released ? FieldValue.serverTimestamp() : null });
    if (bookingId) tx.update(parentRef, { deliveryStatus: input.released ? 'released' : 'uploaded', updatedAt: FieldValue.serverTimestamp() });
    return input.released ? events : [];
  });
  await deliverStoredNotifications(outcome);
  return { success: true };
}, { schema: Schema, requireRole: 'admin' });
