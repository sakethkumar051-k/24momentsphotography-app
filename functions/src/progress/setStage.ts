import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const STAGE_VALUES = [
  'preparing',
  'crew_dispatched',
  'on_site',
  'shoot_in_progress',
  'shoot_complete',
  'data_first_copy',
  'data_copied',
  'sent_to_editing',
  'editing',
  'review_ready',
  'delivered',
] as const;
type Stage = (typeof STAGE_VALUES)[number];

const STAGE_LABELS: Record<Stage, string> = {
  preparing: 'Preparing',
  crew_dispatched: 'Crew dispatched',
  on_site: 'Crew on site',
  shoot_in_progress: 'Shoot in progress',
  shoot_complete: 'Shoot complete',
  data_first_copy: 'First copy completed',
  data_copied: 'Data copied',
  sent_to_editing: 'Sent to editing',
  editing: 'Editing in progress',
  review_ready: 'Ready for review',
  delivered: 'Delivered',
};

const inputSchema = z.discriminatedUnion('target', [
  z.object({
    target: z.literal('booking'),
    bookingId: z.string().min(1),
    stage: z.enum(STAGE_VALUES),
    note: z.string().max(500).optional(),
  }),
  z.object({
    target: z.literal('weddingEvent'),
    weddingId: z.string().min(1),
    eventId: z.string().min(1),
    stage: z.enum(STAGE_VALUES),
    note: z.string().max(500).optional(),
  }),
]);

export const setProgressStage = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }

    const callerSnap = await db
      .collection('users')
      .doc(request.auth.uid)
      .get();
    const callerRole = callerSnap.data()?.role;

    let input: z.infer<typeof inputSchema>;
    try {
      input = inputSchema.parse(request.data);
    } catch {
      throw new HttpsError('invalid-argument', 'Invalid input');
    }

    const stageEntry = {
      stage: input.stage,
      at: Timestamp.now(),
      byUid: request.auth.uid,
      ...(input.note ? { note: input.note } : {}),
    };

    if (input.target === 'booking') {
      // Admin OR the assigned photographer on the booking.
      const ref = db.collection('bookings').doc(input.bookingId);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new HttpsError('not-found', 'Booking not found');
      }
      const booking = snap.data()!;
      const isAdmin = callerRole === 'admin';
      const isAssigned = booking.assignedPhotographerId === request.auth.uid;
      if (!isAdmin && !isAssigned) {
        throw new HttpsError(
          'permission-denied',
          'Only admin or the assigned photographer can update booking progress',
        );
      }

      await ref.update({
        progress: {
          stage: input.stage,
          history: FieldValue.arrayUnion(stageEntry),
          updatedAt: FieldValue.serverTimestamp(),
        },
        ...deriveBookingStatus(input.stage),
        updatedAt: FieldValue.serverTimestamp(),
      });

      const customerId = booking.customerId;
      if (customerId) {
        await sendPushNotification(
          customerId,
          'Booking update',
          STAGE_LABELS[input.stage],
          { type: 'booking_status', bookingId: input.bookingId },
        );
      }
      return { success: true };
    }

    // Wedding event branch — admin OR team members assigned to the event.
    const eventRef = db
      .collection('weddings')
      .doc(input.weddingId)
      .collection('events')
      .doc(input.eventId);
    const eventSnap = await eventRef.get();
    if (!eventSnap.exists) {
      throw new HttpsError('not-found', 'Event not found');
    }
    const eventData = eventSnap.data()!;

    const uid = request.auth.uid;
    const isAdmin = callerRole === 'admin';
    const isCrew =
      uid === eventData.brideSide?.teamLeadId ||
      uid === eventData.groomSide?.teamLeadId ||
      (Array.isArray(eventData.brideSide?.photographerIds) &&
        eventData.brideSide.photographerIds.includes(uid)) ||
      (Array.isArray(eventData.groomSide?.photographerIds) &&
        eventData.groomSide.photographerIds.includes(uid)) ||
      (Array.isArray(eventData.brideSide?.videographerIds) &&
        eventData.brideSide.videographerIds.includes(uid)) ||
      (Array.isArray(eventData.groomSide?.videographerIds) &&
        eventData.groomSide.videographerIds.includes(uid));

    if (!isAdmin && !isCrew) {
      throw new HttpsError(
        'permission-denied',
        'Only admin or assigned crew can update event progress',
      );
    }

    await eventRef.update({
      progress: {
        stage: input.stage,
        history: FieldValue.arrayUnion(stageEntry),
        updatedAt: FieldValue.serverTimestamp(),
      },
      ...deriveEventStatus(input.stage),
      updatedAt: FieldValue.serverTimestamp(),
    });

    // Notify the wedding's customer.
    const wedSnap = await db.collection('weddings').doc(input.weddingId).get();
    const customerId = wedSnap.data()?.customerId;
    if (customerId) {
      const eventLabel =
        eventData.customLabel ||
        eventData.eventType ||
        'Event';
      await sendPushNotification(
        customerId,
        `${eventLabel}`,
        STAGE_LABELS[input.stage],
        {
          type: 'event_progress',
          weddingId: input.weddingId,
          eventId: input.eventId,
        },
      );
    }
    return { success: true };
  },
);

function deriveBookingStatus(stage: Stage): Record<string, string> {
  if (stage === 'delivered' || stage === 'review_ready') {
    return { status: 'delivered' };
  }
  if (
    stage === 'shoot_complete' ||
    stage === 'data_first_copy' ||
    stage === 'data_copied' ||
    stage === 'sent_to_editing' ||
    stage === 'editing'
  ) {
    return { status: 'completed' };
  }
  if (stage === 'shoot_in_progress' || stage === 'on_site') {
    return { status: 'in_progress' };
  }
  return {};
}

function deriveEventStatus(stage: Stage): Record<string, string> {
  if (stage === 'delivered' || stage === 'review_ready') {
    return { status: 'delivered' };
  }
  if (
    stage === 'shoot_complete' ||
    stage === 'data_first_copy' ||
    stage === 'data_copied' ||
    stage === 'sent_to_editing' ||
    stage === 'editing'
  ) {
    return { status: 'completed' };
  }
  if (stage === 'shoot_in_progress' || stage === 'on_site') {
    return { status: 'in_progress' };
  }
  if (stage === 'crew_dispatched') {
    return { status: 'team_assigned' };
  }
  return {};
}
