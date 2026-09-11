import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins, sendPushNotification } from '@/lib/notifications';

const Schema = z.object({
  parentType: z.enum(['wedding', 'booking', 'weddingEvent']),
  /** Booking id, wedding id, or `${weddingId}__${eventId}` for event chat. */
  parentId: z.string().min(1),
  text: z.string().trim().min(1).max(2000),
});

const CREW_ROLES = [
  'photographer',
  'videographer',
  'team_lead',
  'editor',
] as const;

function previewOf(text: string): string {
  return text.length > 80 ? `${text.slice(0, 77).trim()}…` : text;
}

function parseEventParent(parentId: string): {
  weddingId: string;
  eventId: string;
} | null {
  const idx = parentId.indexOf('__');
  if (idx <= 0 || idx === parentId.length - 2) return null;
  return {
    weddingId: parentId.slice(0, idx),
    eventId: parentId.slice(idx + 2),
  };
}

function uniqueStrings(ids: unknown[]): string[] {
  const out: string[] = [];
  const seen: Record<string, true> = {};
  for (const id of ids) {
    if (typeof id === 'string' && id.length > 0 && !seen[id]) {
      seen[id] = true;
      out.push(id);
    }
  }
  return out;
}

function rosterUids(event: Record<string, unknown>): string[] {
  const bride = (event.brideSide ?? {}) as Record<string, unknown>;
  const groom = (event.groomSide ?? {}) as Record<string, unknown>;
  return uniqueStrings([
    bride.teamLeadId,
    groom.teamLeadId,
    ...((bride.photographerIds as string[]) ?? []),
    ...((bride.videographerIds as string[]) ?? []),
    ...((groom.photographerIds as string[]) ?? []),
    ...((groom.videographerIds as string[]) ?? []),
    ...(Array.isArray(event.assignedCrewUids)
      ? (event.assignedCrewUids as string[])
      : []),
  ]);
}

function isOnRoster(event: Record<string, unknown>, uid: string): boolean {
  return rosterUids(event).includes(uid);
}

/**
 * Chat on a wedding, booking, or wedding-event thread. Writes the message,
 * then notifies everyone else on that thread.
 *
 * Event chat is crew ↔ studio (not the couple). Booking/wedding chat still
 * includes the customer.
 */
export const POST = defineFn(
  async (ctx, input) => {
    const role = ctx.role ?? '';
    const isAdmin = role === 'admin';
    const isCustomer = role === 'customer';
    const isCrew = (CREW_ROLES as readonly string[]).includes(role);

    if (!isAdmin && !isCustomer && !isCrew) {
      throw new FnError('Forbidden', 403);
    }

    const senderSnap = await adminDb.collection('users').doc(ctx.uid).get();
    const senderName = isAdmin
      ? '24 Moments'
      : String(senderSnap.data()?.name || (isCustomer ? 'Customer' : 'Crew'));
    const senderRole = isAdmin
      ? 'admin'
      : isCustomer
        ? 'customer'
        : role;

    if (input.parentType === 'weddingEvent') {
      if (isCustomer) {
        throw new FnError('Event chat is for the studio crew', 403);
      }
      const parsed = parseEventParent(input.parentId);
      if (!parsed) throw new FnError('Invalid event thread', 400);
      const { weddingId, eventId } = parsed;
      const eventRef = adminDb
        .collection('weddings')
        .doc(weddingId)
        .collection('events')
        .doc(eventId);
      const eventSnap = await eventRef.get();
      if (!eventSnap.exists) throw new FnError('Event not found', 404);
      const event = eventSnap.data() as Record<string, unknown>;

      if (isCrew && !isOnRoster(event, ctx.uid)) {
        const assignSnap = await adminDb
          .collection('workAssignments')
          .where('parentId', '==', input.parentId)
          .limit(40)
          .get();
        const assigned = assignSnap.docs.some(
          (d) => d.data().assigneeUid === ctx.uid,
        );
        if (!assigned) throw new FnError('Not assigned to this event', 403);
        await eventRef.update({
          assignedCrewUids: FieldValue.arrayUnion(ctx.uid),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      await eventRef.collection('messages').add({
        senderId: ctx.uid,
        senderRole,
        senderName,
        text: input.text,
        readByAdmin: isAdmin,
        readByCrew: isCrew,
        sentAt: FieldValue.serverTimestamp(),
      });

      const preview = previewOf(input.text);
      const eventLabel = String(event.customLabel || event.eventType || 'Event');
      const couple =
        event.brideName && event.groomName
          ? `${event.brideName} & ${event.groomName}`
          : String(event.customerName || 'Wedding');
      const threadLabel = `${couple} · ${eventLabel}`;
      const data: Record<string, string> = {
        type: 'studio_message',
        weddingId,
        eventId,
        threadLabel,
        preview,
      };

      const extraAssignees = uniqueStrings(
        (
          await adminDb
            .collection('workAssignments')
            .where('parentId', '==', input.parentId)
            .limit(40)
            .get()
        ).docs.map((d) => d.data().assigneeUid),
      );

      if (extraAssignees.length > 0) {
        await eventRef.update({
          assignedCrewUids: FieldValue.arrayUnion(...extraAssignees),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      const recipients = uniqueStrings(
        [...rosterUids(event), ...extraAssignees].filter(
          (id) => id !== ctx.uid,
        ),
      );

      const crewPushes = recipients.map((uid) =>
        sendPushNotification(
          uid,
          isAdmin ? '24 Moments' : `${senderName} · ${eventLabel}`,
          preview,
          data,
        ),
      );
      await Promise.all(
        isAdmin
          ? crewPushes
          : [notifyAllAdmins(senderName, preview, data), ...crewPushes],
      );

      return { success: true };
    }

    const col = input.parentType === 'wedding' ? 'weddings' : 'bookings';
    const parentRef = adminDb.collection(col).doc(input.parentId);
    const parentSnap = await parentRef.get();
    if (!parentSnap.exists) throw new FnError('Record not found', 404);
    const parent = parentSnap.data()!;
    const customerId = String(parent.customerId || '');
    const photographerId = String(parent.assignedPhotographerId || '');

    if (isCustomer && customerId !== ctx.uid) {
      throw new FnError('Not your booking', 403);
    }
    if (isCrew) {
      if (input.parentType !== 'booking' || photographerId !== ctx.uid) {
        throw new FnError('Not assigned to this job', 403);
      }
    }

    await parentRef.collection('messages').add({
      senderId: ctx.uid,
      senderRole,
      senderName,
      text: input.text,
      readByAdmin: isAdmin,
      readByCustomer: isCustomer,
      ...(input.parentType === 'booking'
        ? { readByPhotographer: isCrew }
        : {}),
      sentAt: FieldValue.serverTimestamp(),
    });

    const preview = previewOf(input.text);
    const threadLabel =
      parent.brideName && parent.groomName
        ? `${parent.brideName} & ${parent.groomName}`
        : String(parent.customerName || 'your booking');
    const data: Record<string, string> =
      input.parentType === 'wedding'
        ? { type: 'studio_message', weddingId: input.parentId, threadLabel }
        : { type: 'studio_message', bookingId: input.parentId, threadLabel };

    const notify = (userId: string, title: string) =>
      userId && userId !== ctx.uid
        ? sendPushNotification(userId, title, preview, { ...data, preview })
        : Promise.resolve();

    if (isAdmin) {
      await Promise.all([
        notify(customerId, '24 Moments'),
        notify(photographerId, `${threadLabel} — studio message`),
      ]);
    } else if (isCustomer) {
      await notifyAllAdmins(senderName, preview, {
        ...data,
        preview,
        type: 'studio_message',
      });
      await notify(photographerId, `${senderName} sent a message`);
    } else {
      await notifyAllAdmins(senderName, preview, { ...data, preview });
      await notify(customerId, senderName);
    }

    return { success: true };
  },
  {
    schema: Schema,
    requireRole: ['admin', 'customer', ...CREW_ROLES],
  },
);
