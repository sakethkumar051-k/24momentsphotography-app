import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';

const baseShape = {
  assigneeUid: z.string().min(1),
  title: z.string().min(1).max(200),
  description: z.string().max(4000).default(''),
  workDateMillis: z.number().int().nonnegative(),
};

const Schema = z.discriminatedUnion('parentType', [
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

export const POST = defineFn(
  async (ctx, input) => {
    const assigneeSnap = await adminDb
      .collection('users')
      .doc(input.assigneeUid)
      .get();
    if (!assigneeSnap.exists) throw new FnError('Assignee not found', 404);
    const assignee = assigneeSnap.data()!;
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
      parentLabel =
        `${booking.serviceType ?? 'Booking'} · ${booking.customerName ?? ''} · ${dateStr}`.trim();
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
      const eventLabel = event.customLabel || event.eventType || 'Event';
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
      createdByAdminId: ctx.uid,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (input.assignmentId) {
      const ref = adminDb.collection('workAssignments').doc(input.assignmentId);
      const snap = await ref.get();
      if (!snap.exists) throw new FnError('Assignment not found', 404);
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
        await adminDb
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

    const ref = adminDb.collection('workAssignments').doc();
    await ref.set({ ...data, createdAt: FieldValue.serverTimestamp() });

    if (input.parentType === 'weddingEvent') {
      await adminDb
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

    return { id: ref.id, created: true };
  },
  { schema: Schema, requireRole: 'admin' },
);
