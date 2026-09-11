import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const baseShape = {
  assigneeUid: z.string().min(1),
  title: z.string().min(1).max(200),
  description: z.string().max(4000).default(''),
  workDateMillis: z.number().int().nonnegative(),
};

const inputSchema = z.discriminatedUnion('parentType', [
  z.object({
    parentType: z.literal('booking'),
    bookingId: z.string().min(1),
    assignmentId: z.string().optional(),
    ...baseShape,
  }),
  z.object({
    parentType: z.literal('weddingEvent'),
    weddingId: z.string().min(1),
    eventId: z.string().min(1),
    assignmentId: z.string().optional(),
    ...baseShape,
  }),
]);

export const upsertWorkAssignment = onCall(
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

    // Resolve assignee details + parent label.
    const assigneeSnap = await db
      .collection('users')
      .doc(input.assigneeUid)
      .get();
    if (!assigneeSnap.exists) {
      throw new HttpsError('not-found', 'Assignee not found');
    }
    const assignee = assigneeSnap.data()!;
    const role = assignee.role as string | undefined;
    if (
      role !== 'photographer' &&
      role !== 'videographer' &&
      role !== 'editor' &&
      role !== 'team_lead'
    ) {
      throw new HttpsError(
        'failed-precondition',
        'Assignee must be a photographer, videographer, editor or team lead',
      );
    }

    let parentLabel: string;
    let parentDocId: string;
    let parentFields: Record<string, unknown>;

    if (input.parentType === 'booking') {
      const bookingSnap = await db
        .collection('bookings')
        .doc(input.bookingId)
        .get();
      if (!bookingSnap.exists) {
        throw new HttpsError('not-found', 'Booking not found');
      }
      const booking = bookingSnap.data()!;
      const dateStr = booking.eventDate?.toDate
        ? (booking.eventDate.toDate() as Date).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
          })
        : '';
      parentLabel = `${booking.serviceType ?? 'Booking'} · ${booking.customerName ?? ''} · ${dateStr}`.trim();
      parentDocId = input.bookingId;
      parentFields = {
        bookingId: input.bookingId,
      };
    } else {
      const eventSnap = await db
        .collection('weddings')
        .doc(input.weddingId)
        .collection('events')
        .doc(input.eventId)
        .get();
      if (!eventSnap.exists) {
        throw new HttpsError('not-found', 'Wedding event not found');
      }
      const event = eventSnap.data()!;
      const wedSnap = await db
        .collection('weddings')
        .doc(input.weddingId)
        .get();
      const wed = wedSnap.data();
      const dateStr = event.eventDate?.toDate
        ? (event.eventDate.toDate() as Date).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
          })
        : '';
      const eventLabel =
        event.customLabel || event.eventType || 'Event';
      parentLabel = `${wed ? `${wed.brideName} & ${wed.groomName} · ` : ''}${eventLabel}${dateStr ? ` · ${dateStr}` : ''}`;
      parentDocId = `${input.weddingId}__${input.eventId}`;
      parentFields = {
        weddingId: input.weddingId,
        weddingEventId: input.eventId,
      };
    }

    const data = {
      parentType: input.parentType,
      parentId: parentDocId,
      ...parentFields,
      parentLabel,
      assigneeUid: input.assigneeUid,
      assigneeName: assignee.name ?? 'Crew',
      assigneeRole: role,
      title: input.title,
      description: input.description,
      workDate: Timestamp.fromMillis(input.workDateMillis),
      status: 'pending',
      startedAt: null,
      completedAt: null,
      blockedReason: null,
      createdByAdminId: request.auth.uid,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (input.assignmentId) {
      const ref = db.collection('workAssignments').doc(input.assignmentId);
      const snap = await ref.get();
      if (!snap.exists) {
        throw new HttpsError('not-found', 'Assignment not found');
      }
      // Don't overwrite status fields on edit; preserve existing status.
      const existing = snap.data()!;
      await ref.update({
        ...data,
        status: existing.status,
        startedAt: existing.startedAt ?? null,
        completedAt: existing.completedAt ?? null,
        blockedReason: existing.blockedReason ?? null,
        createdByAdminId: existing.createdByAdminId,
        createdAt: existing.createdAt,
      });
      if (input.parentType === 'weddingEvent') {
        await db
          .collection('weddings')
          .doc(input.weddingId)
          .collection('events')
          .doc(input.eventId)
          .update({
            assignedCrewUids: FieldValue.arrayUnion(input.assigneeUid),
            updatedAt: FieldValue.serverTimestamp(),
          });
      }
      return { id: input.assignmentId, updated: true };
    }

    const ref = db.collection('workAssignments').doc();
    await ref.set({
      ...data,
      createdAt: FieldValue.serverTimestamp(),
    });

    if (input.parentType === 'weddingEvent') {
      await db
        .collection('weddings')
        .doc(input.weddingId)
        .collection('events')
        .doc(input.eventId)
        .update({
          assignedCrewUids: FieldValue.arrayUnion(input.assigneeUid),
          updatedAt: FieldValue.serverTimestamp(),
        });
    }

    await sendPushNotification(
      input.assigneeUid,
      'New work assignment',
      input.title,
      { type: 'event_assigned', assignmentId: ref.id },
    );

    return { id: ref.id, created: true };
  },
);
