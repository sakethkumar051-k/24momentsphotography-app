import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';

const Schema = z.object({
  deliveryId: z.string().min(1),
  selectedPhotoUrls: z.array(z.string().min(1)).max(2000),
});

export const POST = defineFn(
  async (ctx, input) => {
    const ref = adminDb.collection('deliveries').doc(input.deliveryId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Delivery not found', 404);
    const delivery = snap.data()!;
    if (delivery.released !== true) {
      throw new FnError('Delivery is not yet released', 409);
    }

    let customerId: string | null = null;
    let parentRef: FirebaseFirestore.DocumentReference | null = null;

    if (delivery.bookingId) {
      const bs = await adminDb
        .collection('bookings')
        .doc(delivery.bookingId)
        .get();
      const booking = bs.data();
      if (!booking) throw new FnError('Booking not found', 404);
      customerId = booking.customerId ?? null;
      parentRef = bs.ref;
    } else if (delivery.weddingId && delivery.weddingEventId) {
      const ws = await adminDb
        .collection('weddings')
        .doc(delivery.weddingId)
        .get();
      const wedding = ws.data();
      if (!wedding) throw new FnError('Wedding not found', 404);
      customerId = wedding.customerId ?? null;
      parentRef = adminDb
        .collection('weddings')
        .doc(delivery.weddingId)
        .collection('events')
        .doc(delivery.weddingEventId);
    } else {
      throw new FnError('Delivery has no resolvable parent', 409);
    }

    if (customerId !== ctx.uid) {
      throw new FnError('Not your delivery', 403);
    }

    const releasedSet = new Set<string>(
      Array.isArray(delivery.photoUrls) ? delivery.photoUrls : [],
    );
    const cleaned = input.selectedPhotoUrls.filter((u) => releasedSet.has(u));

    await ref.update({
      selectedPhotoUrls: cleaned,
      selectionSubmittedAt: FieldValue.serverTimestamp(),
      selectionSubmittedByUid: ctx.uid,
    });

    if (parentRef) {
      const parentSnap = await parentRef.get();
      const parent = parentSnap.data() ?? {};
      const currentStage: string | undefined = parent.album?.stage;
      if (currentStage === 'photos_selecting' || !currentStage) {
        const stageEntry = {
          stage: 'photos_selected',
          at: Timestamp.now(),
          byUid: ctx.uid,
        };
        await parentRef.update({
          'album.stage': 'photos_selected',
          'album.history': FieldValue.arrayUnion(stageEntry),
          'album.updatedAt': FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }

    await notifyAllAdmins(
      'Photo selection received',
      `${cleaned.length} photo${cleaned.length === 1 ? '' : 's'} chosen for the album`,
      delivery.bookingId
        ? { type: 'photos_ready', bookingId: delivery.bookingId }
        : {
            type: 'photos_ready',
            weddingId: delivery.weddingId ?? '',
            eventId: delivery.weddingEventId ?? '',
          },
    );

    return { count: cleaned.length };
  },
  { schema: Schema },
);
