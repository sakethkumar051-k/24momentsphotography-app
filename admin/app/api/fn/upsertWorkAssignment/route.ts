import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';
import { humanize } from '@/lib/labels';
import { createHash } from 'node:crypto';

const DocumentId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const baseShape = {
  assigneeUid: DocumentId,
  title: z.string().min(1).max(200),
  description: z.string().max(4000).default(''),
  workDateMillis: z.number().int().nonnegative().max(4102444800000),
  requestId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
};

const Schema = z.discriminatedUnion('parentType', [
  z.object({
    parentType: z.literal('booking'),
    bookingId: DocumentId,
    assignmentId: DocumentId.optional(),
    ...baseShape,
  }),
  z.object({
    parentType: z.literal('weddingEvent'),
    weddingId: DocumentId,
    eventId: DocumentId,
    assignmentId: DocumentId.optional(),
    ...baseShape,
  }),
]);

export const POST = defineFn(
  async (ctx, input) => {
    const assigneeSnap = await adminDb
      .collection('users')
      .doc(input.assigneeUid)
      .get();
    if (!assigneeSnap.exists) throw new FnError('Assignee not found', 404);
    const assignee = assigneeSnap.data()!;
    if (assignee.isActive === false) throw new FnError('Crew member is inactive', 409);
    const role = assignee.role as string | undefined;
    if (
      role !== 'photographer' &&
      role !== 'videographer' &&
      role !== 'editor' &&
      role !== 'team_lead'
    ) {
      throw new FnError(
        'Assignee must be a photographer, videographer, editor or team lead',
        409,
      );
    }

    let parentLabel: string;
    let parentDocId: string;
    let parentFields: Record<string, unknown>;

    if (input.parentType === 'booking') {
      const bookingSnap = await adminDb
        .collection('bookings')
        .doc(input.bookingId)
        .get();
      if (!bookingSnap.exists) throw new FnError('Booking not found', 404);
      const booking = bookingSnap.data()!;
      const dateStr = booking.eventDate?.toDate
        ? (booking.eventDate.toDate() as Date).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
          })
        : '';
      parentLabel = [booking.serviceType ? humanize(booking.serviceType) : 'Booking', booking.customerName, dateStr].filter(Boolean).join(' · ');
      parentDocId = input.bookingId;
      parentFields = { bookingId: input.bookingId };
    } else {
      const eventSnap = await adminDb
        .collection('weddings')
        .doc(input.weddingId)
        .collection('events')
        .doc(input.eventId)
        .get();
      if (!eventSnap.exists)
        throw new FnError('Wedding event not found', 404);
      const event = eventSnap.data()!;
      const wedSnap = await adminDb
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
      const eventLabel = event.customLabel || (event.eventType ? humanize(event.eventType) : 'Event');
      const couple = wed ? (wed.brideName && wed.groomName ? `${wed.brideName} & ${wed.groomName}` : wed.customerName || null) : null;
      parentLabel = [couple, eventLabel, dateStr].filter(Boolean).join(' · ');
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
      createdByAdminId: ctx.uid,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (input.assignmentId) {
      const ref = adminDb.collection('workAssignments').doc(input.assignmentId);
      await adminDb.runTransaction(async transaction => {
        const snap = await transaction.get(ref);
        if (!snap.exists) throw new FnError('Assignment not found', 404);
        const existing = snap.data()!;
        if (existing.parentId !== parentDocId || existing.parentType !== input.parentType) {
          throw new FnError('Assignment belongs to another job', 403);
        }
        // Edit only the planned work. A simultaneous status update must not
        // be replaced with the status seen when this form was opened.
        transaction.update(ref, {
          parentLabel,
          assigneeUid: input.assigneeUid,
          assigneeName: assignee.name ?? 'Crew',
          assigneeRole: role,
          title: input.title,
          description: input.description,
          workDate: Timestamp.fromMillis(input.workDateMillis),
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (input.parentType === 'weddingEvent') {
          transaction.update(
            adminDb.collection('weddings').doc(input.weddingId).collection('events').doc(input.eventId),
            { assignedCrewUids: FieldValue.arrayUnion(input.assigneeUid), updatedAt: FieldValue.serverTimestamp() },
          );
        }
      });
      return { id: input.assignmentId, updated: true };
    }

    const requestKey = input.requestId
      ? createHash('sha256').update(`${ctx.uid}:${input.requestId}`).digest('hex')
      : null;
    const requestHash = createHash('sha256').update(JSON.stringify({
      parentType: input.parentType, parentId: parentDocId, assigneeUid: input.assigneeUid,
      title: input.title, description: input.description, workDateMillis: input.workDateMillis,
    })).digest('hex');
    const assignmentsCollection = adminDb.collection('workAssignments');
    const ref = requestKey ? assignmentsCollection.doc(requestKey) : assignmentsCollection.doc();
    const created = await adminDb.runTransaction(async transaction => {
      const existing = await transaction.get(ref);
      if (existing.exists) {
        const previous = existing.data()!;
        if (previous.requestHash !== requestHash || previous.createdByAdminId !== ctx.uid) {
          throw new FnError('This save request was already used for different details', 409);
        }
        return false;
      }
      transaction.create(ref, { ...data, requestHash, createdAt: FieldValue.serverTimestamp() });
      if (input.parentType === 'weddingEvent') {
        transaction.update(
          adminDb.collection('weddings').doc(input.weddingId).collection('events').doc(input.eventId),
          { assignedCrewUids: FieldValue.arrayUnion(input.assigneeUid), updatedAt: FieldValue.serverTimestamp() },
        );
      }
      return true;
    });

    if (created) await sendPushNotification(
      input.assigneeUid,
      'New work assignment',
      input.title,
      {
        type: 'event_assigned',
        assignmentId: ref.id,
        ...(input.parentType === 'booking'
          ? { bookingId: input.bookingId }
          : {
              weddingId: input.weddingId,
              eventId: input.eventId,
            }),
      },
    );

    return { id: ref.id, created };
  },
  { schema: Schema, requireRole: 'admin' },
);
