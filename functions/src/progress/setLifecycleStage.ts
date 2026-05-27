import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const ALBUM_STAGES = [
  'not_started',
  'photos_selecting',
  'photos_selected',
  'design_in_progress',
  'printing',
  'shipped',
  'delivered',
] as const;

const DISK_STAGES = [
  'in_studio',
  'queued_for_dispatch',
  'in_transit',
  'delivered_to_customer',
  'returned',
] as const;

const ALBUM_LABELS: Record<(typeof ALBUM_STAGES)[number], string> = {
  not_started: 'Album not started',
  photos_selecting: 'Customer selecting photos',
  photos_selected: 'Photos selected',
  design_in_progress: 'Album design in progress',
  printing: 'Album in printing',
  shipped: 'Album shipped',
  delivered: 'Album delivered',
};

const DISK_LABELS: Record<(typeof DISK_STAGES)[number], string> = {
  in_studio: 'Disk at studio',
  queued_for_dispatch: 'Disk queued for dispatch',
  in_transit: 'Disk in transit',
  delivered_to_customer: 'Disk delivered',
  returned: 'Disk returned to studio',
};

const baseFields = {
  trackingNumber: z.string().max(100).optional(),
  note: z.string().max(500).optional(),
};

const inputSchema = z.discriminatedUnion('target', [
  z.object({
    target: z.literal('booking'),
    bookingId: z.string().min(1),
    track: z.enum(['album', 'diskDelivery']),
    stage: z.string().min(1),
    ...baseFields,
  }),
  z.object({
    target: z.literal('weddingEvent'),
    weddingId: z.string().min(1),
    eventId: z.string().min(1),
    track: z.enum(['album', 'diskDelivery']),
    stage: z.string().min(1),
    ...baseFields,
  }),
]);

function validateStage(track: 'album' | 'diskDelivery', stage: string) {
  const allowed: readonly string[] =
    track === 'album' ? ALBUM_STAGES : DISK_STAGES;
  if (!allowed.includes(stage)) {
    throw new HttpsError(
      'invalid-argument',
      `Stage "${stage}" is not valid for ${track}`,
    );
  }
}

export const setLifecycleStage = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }
    const callerSnap = await db
      .collection('users')
      .doc(request.auth.uid)
      .get();
    if (callerSnap.data()?.role !== 'admin') {
      throw new HttpsError('permission-denied', 'Admin only');
    }

    let input: z.infer<typeof inputSchema>;
    try {
      input = inputSchema.parse(request.data);
    } catch {
      throw new HttpsError('invalid-argument', 'Invalid input');
    }

    validateStage(input.track, input.stage);

    const stageEntry = {
      stage: input.stage,
      at: Timestamp.now(),
      byUid: request.auth.uid,
      ...(input.note ? { note: input.note } : {}),
    };

    const updates: Record<string, unknown> = {
      [`${input.track}.stage`]: input.stage,
      [`${input.track}.history`]: FieldValue.arrayUnion(stageEntry),
      [`${input.track}.updatedAt`]: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (input.trackingNumber !== undefined) {
      updates[`${input.track}.trackingNumber`] =
        input.trackingNumber.length > 0 ? input.trackingNumber : null;
    }

    const labels = input.track === 'album' ? ALBUM_LABELS : DISK_LABELS;
    const stageLabel =
      labels[input.stage as keyof typeof labels] ?? input.stage;

    if (input.target === 'booking') {
      const ref = db.collection('bookings').doc(input.bookingId);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new HttpsError('not-found', 'Booking not found');
      }
      await ref.update(updates);
      const customerId = snap.data()?.customerId;
      if (customerId) {
        await sendPushNotification(
          customerId,
          input.track === 'album' ? 'Album update' : 'Disk delivery update',
          stageLabel,
          { type: 'photos_ready', bookingId: input.bookingId },
        );
      }
      return { success: true };
    }

    const ref = db
      .collection('weddings')
      .doc(input.weddingId)
      .collection('events')
      .doc(input.eventId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Wedding event not found');
    }
    await ref.update(updates);

    const wedSnap = await db
      .collection('weddings')
      .doc(input.weddingId)
      .get();
    const customerId = wedSnap.data()?.customerId;
    if (customerId) {
      await sendPushNotification(
        customerId,
        input.track === 'album' ? 'Album update' : 'Disk delivery update',
        stageLabel,
        {
          type: 'photos_ready',
          weddingId: input.weddingId,
          eventId: input.eventId,
        },
      );
    }
    return { success: true };
  },
);
