import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { notifyAllAdmins } from '../notifications/send';

const inputSchema = z.object({
  deliveryId: z.string().min(1),
  selectedPhotoUrls: z.array(z.string().min(1)).max(2000),
});

/**
 * Lets a customer submit their photo selection for an album. Only the
 * customer who owns the parent (booking or wedding) can submit. The delivery
 * doc itself is admin-write-only via Firestore rules; this callable runs
 * with admin SDK and validates ownership before writing.
 *
 * After submission, we also bump the parent's album lifecycle to
 * `photos_selected` if it was at `photos_selecting` so admin sees the
 * progress without an extra click.
 */
export const submitPhotoSelection = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }
    let input: z.infer<typeof inputSchema>;
    try {
      input = inputSchema.parse(request.data);
    } catch {
      throw new HttpsError('invalid-argument', 'Invalid input');
    }

    const deliveryRef = db.collection('deliveries').doc(input.deliveryId);
    const deliverySnap = await deliveryRef.get();
    if (!deliverySnap.exists) {
      throw new HttpsError('not-found', 'Delivery not found');
    }
    const delivery = deliverySnap.data()!;
    if (delivery.released !== true) {
      throw new HttpsError(
        'failed-precondition',
        'Delivery is not yet released',
      );
    }

    const uid = request.auth.uid;
    let customerId: string | null = null;
    let parentRefForLifecycle: FirebaseFirestore.DocumentReference | null = null;

    if (delivery.bookingId) {
      const snap = await db
        .collection('bookings')
        .doc(delivery.bookingId)
        .get();
      const booking = snap.data();
      if (!booking) {
        throw new HttpsError('not-found', 'Booking not found');
      }
      customerId = booking.customerId ?? null;
      parentRefForLifecycle = snap.ref;
    } else if (delivery.weddingId && delivery.weddingEventId) {
      const wedSnap = await db
        .collection('weddings')
        .doc(delivery.weddingId)
        .get();
      const wedding = wedSnap.data();
      if (!wedding) {
        throw new HttpsError('not-found', 'Wedding not found');
      }
      customerId = wedding.customerId ?? null;
      parentRefForLifecycle = db
        .collection('weddings')
        .doc(delivery.weddingId)
        .collection('events')
        .doc(delivery.weddingEventId);
    } else {
      throw new HttpsError(
        'failed-precondition',
        'Delivery has no resolvable parent',
      );
    }

    if (customerId !== uid) {
      throw new HttpsError('permission-denied', 'Not your delivery');
    }

    // Sanity check: every selected URL must be in the released set.
    const releasedSet = new Set<string>(
      Array.isArray(delivery.photoUrls) ? delivery.photoUrls : [],
    );
    const cleaned = input.selectedPhotoUrls.filter((u) => releasedSet.has(u));

    await deliveryRef.update({
      selectedPhotoUrls: cleaned,
      selectionSubmittedAt: FieldValue.serverTimestamp(),
      selectionSubmittedByUid: uid,
    });

    // Auto-advance album lifecycle to photos_selected if currently
    // photos_selecting / not_started.
    if (parentRefForLifecycle) {
      const parentSnap = await parentRefForLifecycle.get();
      const parent = parentSnap.data() ?? {};
      const currentStage: string | undefined = parent.album?.stage;
      if (currentStage === 'photos_selecting' || !currentStage) {
        const stageEntry = {
          stage: 'photos_selected',
          at: Timestamp.now(),
          byUid: uid,
        };
        await parentRefForLifecycle.update({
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
);
