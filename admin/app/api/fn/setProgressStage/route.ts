import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification, notifyAllAdmins } from '@/lib/notifications';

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

const Schema = z.discriminatedUnion('target', [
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

function deriveBookingStatus(stage: Stage): Record<string, string> {
  // "Ready for review" means edited photos are waiting for the studio's check,
  // not that the customer has them. Only "Delivered" closes the job.
  if (stage === 'delivered') {
    return { status: 'delivered' };
  }
  if (
    stage === 'review_ready' ||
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
  if (stage === 'delivered') {
    return { status: 'delivered' };
  }
  if (
    stage === 'review_ready' ||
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

export const POST = defineFn(
  async (ctx, input) => {
    const stageEntry = {
      stage: input.stage,
      at: Timestamp.now(),
      byUid: ctx.uid,
      ...(input.note ? { note: input.note } : {}),
    };

    if (input.target === 'booking') {
      // Admin OR the assigned photographer/videographer on the booking.
      const callerSnap = await adminDb.collection('users').doc(ctx.uid).get();
      const role = ctx.role ?? callerSnap.data()?.role;
      const ref = adminDb.collection('bookings').doc(input.bookingId);
      const snap = await ref.get();
      if (!snap.exists) throw new FnError('Booking not found', 404);
      const booking = snap.data()!;
      const isAdmin = role === 'admin';
      const isAssigned = booking.assignedPhotographerId === ctx.uid;
      if (!isAdmin && !isAssigned) {
        throw new FnError(
          'Only admin or the assigned photographer can update booking progress',
          403,
        );
      }
      if (['pending', 'declined', 'cancelled'].includes(booking.status)) {
        throw new FnError('Shoot-day stages can only be updated on a confirmed booking.', 409);
      }
      await ref.update({
        'progress.stage': input.stage,
        'progress.history': FieldValue.arrayUnion(stageEntry),
        'progress.updatedAt': FieldValue.serverTimestamp(),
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
      if (!isAdmin) {
        await notifyAllAdmins(
          'Stage updated',
          `${booking.customerName ?? 'Booking'}: ${STAGE_LABELS[input.stage]}`,
          { type: 'booking_status', bookingId: input.bookingId },
        );
      }
      return { success: true };
    }

    // Wedding event branch — admin OR assigned crew.
    const eventRef = adminDb
      .collection('weddings')
      .doc(input.weddingId)
      .collection('events')
      .doc(input.eventId);
    const eventSnap = await eventRef.get();
    if (!eventSnap.exists) throw new FnError('Event not found', 404);
    const eventData = eventSnap.data()!;

    const callerSnap = await adminDb.collection('users').doc(ctx.uid).get();
    const role = ctx.role ?? callerSnap.data()?.role;
    const isAdmin = role === 'admin';
    const isCrew =
      ctx.uid === eventData.brideSide?.teamLeadId ||
      ctx.uid === eventData.groomSide?.teamLeadId ||
      (Array.isArray(eventData.brideSide?.photographerIds) &&
        eventData.brideSide.photographerIds.includes(ctx.uid)) ||
      (Array.isArray(eventData.groomSide?.photographerIds) &&
        eventData.groomSide.photographerIds.includes(ctx.uid)) ||
      (Array.isArray(eventData.brideSide?.videographerIds) &&
        eventData.brideSide.videographerIds.includes(ctx.uid)) ||
      (Array.isArray(eventData.groomSide?.videographerIds) &&
        eventData.groomSide.videographerIds.includes(ctx.uid));

    if (!isAdmin && !isCrew) {
      throw new FnError(
        'Only admin or assigned crew can update event progress',
        403,
      );
    }

    // "Crew dispatched" must not label a function "Team assigned" when nobody
    // has been assigned to it yet.
    const hasCrew = ['brideSide', 'groomSide'].some(side => {
      const team = eventData[side];
      return !!team?.teamLeadId || (team?.photographerIds?.length ?? 0) > 0 || (team?.videographerIds?.length ?? 0) > 0;
    });
    const derivedStatus = deriveEventStatus(input.stage);
    const eventStatusUpdate = derivedStatus.status === 'team_assigned' && !hasCrew ? {} : derivedStatus;

    await eventRef.update({
      'progress.stage': input.stage,
      'progress.history': FieldValue.arrayUnion(stageEntry),
      'progress.updatedAt': FieldValue.serverTimestamp(),
      ...eventStatusUpdate,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const weddingRef = adminDb.collection('weddings').doc(input.weddingId);
    const wedSnap = await weddingRef.get();
    const customerId = wedSnap.data()?.customerId;
    const currentStatus = wedSnap.data()?.status as string | undefined;
    if (
      currentStatus &&
      currentStatus !== 'cancelled' &&
      (currentStatus === 'active' ||
        currentStatus === 'completed' ||
        currentStatus === 'delivered')
    ) {
      const allEvents = await weddingRef.collection('events').get();
      const statuses = allEvents.docs.map((d) => d.data().status as string);
      if (statuses.length > 0) {
        const allDelivered = statuses.every((s) => s === 'delivered');
        const allDone = statuses.every(
          (s) => s === 'delivered' || s === 'completed',
        );
        if (allDelivered && currentStatus !== 'delivered') {
          await weddingRef.update({
            status: 'delivered',
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else if (allDone && currentStatus === 'active') {
          await weddingRef.update({
            status: 'completed',
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      }
    }
    if (customerId) {
      const eventLabel =
        eventData.customLabel || String(eventData.eventType || 'Event').replace(/_/g, ' ').replace(/\b\w/g, (letter: string) => letter.toUpperCase());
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
    if (!isAdmin) {
      const eventLabel =
        eventData.customLabel || String(eventData.eventType || 'Event').replace(/_/g, ' ').replace(/\b\w/g, (letter: string) => letter.toUpperCase());
      await notifyAllAdmins(
        'Stage updated',
        `${eventLabel}: ${STAGE_LABELS[input.stage]}`,
        {
          type: 'event_progress',
          weddingId: input.weddingId,
          eventId: input.eventId,
        },
      );
    }
    return { success: true };
  },
  { schema: Schema },
);
