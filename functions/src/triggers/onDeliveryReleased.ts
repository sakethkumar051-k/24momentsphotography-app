import { onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const REGION = 'asia-south1';

export const onDeliveryReleased = onDocumentUpdated(
  { document: 'deliveries/{deliveryId}', region: REGION },
  async (event) => {
    if (!event.data) return;
    const before = event.data.before.data();
    const after = event.data.after.data();
    if (before.released === true || after.released !== true) return;

    const deliveryId = event.params.deliveryId;
    const photoCount: number = after.photoCount ?? after.photoUrls?.length ?? 0;

    let customerId: string | null = null;
    let title = 'Photos ready';
    let body = `${photoCount} photo${photoCount === 1 ? '' : 's'} released`;
    const data: Record<string, string> = {
      type: 'photos_ready',
      deliveryId,
    };

    if (after.bookingId) {
      data.bookingId = after.bookingId;
      const snap = await db.collection('bookings').doc(after.bookingId).get();
      const booking = snap.data();
      if (booking) {
        customerId = booking.customerId ?? null;
        const service = booking.serviceType ?? 'session';
        body = `${photoCount} photos from your ${service} are ready`;
      }
    } else if (after.weddingId) {
      data.weddingId = after.weddingId;
      if (after.weddingEventId) data.eventId = after.weddingEventId;
      const wedSnap = await db
        .collection('weddings')
        .doc(after.weddingId)
        .get();
      const wedding = wedSnap.data();
      if (wedding) {
        customerId = wedding.customerId ?? null;
        if (after.weddingEventId) {
          const evSnap = await db
            .collection('weddings')
            .doc(after.weddingId)
            .collection('events')
            .doc(after.weddingEventId)
            .get();
          const ev = evSnap.data();
          const label = ev?.customLabel || ev?.eventType || 'event';
          title = `${label} — photos ready`;
          body = `${photoCount} photo${photoCount === 1 ? '' : 's'} released`;
        } else {
          title = 'Wedding photos ready';
        }
      }
    }

    if (!customerId) return;

    await sendPushNotification(customerId, title, body, data);
  },
);
