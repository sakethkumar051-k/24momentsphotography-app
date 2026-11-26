import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';
import { SHOOT_LABELS } from '@/lib/shoot-catalogue';

const Schema = z.object({
  parentType: z.enum(['booking', 'wedding']),
  parentId: z.string().trim().min(1).max(80),
  kind: z.enum(['reschedule', 'cancel']),
  /** ISO date the customer would prefer instead. Required for reschedules. */
  preferredDate: z.string().trim().max(40).optional(),
  reason: z
    .string()
    .trim()
    .min(8, 'Please add a short reason (at least 8 characters)')
    .max(600),
});

/**
 * Customers cannot edit a confirmed date themselves — a shoot date change has
 * knock-on effects on crew rosters and other bookings. Instead this records a
 * request the studio acts on, so the couple gets an acknowledgement in the app
 * rather than wondering whether their phone call was noted down.
 */
export const POST = defineFn(
  async (ctx, input) => {
    const collectionName =
      input.parentType === 'booking' ? 'bookings' : 'weddings';
    const parentRef = adminDb.collection(collectionName).doc(input.parentId);
    const ref = adminDb.collection('changeRequests').doc();
    const label = await adminDb.runTransaction(async transaction => {
    const parentSnap = await transaction.get(parentRef);
    if (!parentSnap.exists) throw new FnError('Record not found', 404);

    const parent = parentSnap.data()!;
    if (parent.customerId !== ctx.uid && ctx.role !== 'admin') {
      throw new FnError('Not your booking', 403);
    }

    if (input.kind === 'reschedule' && !input.preferredDate) {
      throw new FnError('Please pick the new date you would like', 400);
    }

    let preferred: Timestamp | null = null;
    if (input.preferredDate) {
      const parsed = new Date(input.preferredDate);
      if (Number.isNaN(parsed.getTime())) {
        throw new FnError('That date could not be read', 400);
      }
      preferred = Timestamp.fromDate(parsed);
    }

    // One open request at a time, so the studio never sees two contradictory
    // asks for the same booking.
    const existing = await transaction.get(adminDb
      .collection('changeRequests')
      .where('parentType', '==', input.parentType)
      .where('parentId', '==', input.parentId)
      .where('status', '==', 'open')
      .limit(1));
    if (!existing.empty) {
      throw new FnError(
        'We already have your earlier request and are looking at it.',
        409,
      );
    }

    const label =
      input.parentType === 'wedding'
        ? `${parent.brideName ?? ''} & ${parent.groomName ?? ''}`.trim()
        : String(parent.customLabel || SHOOT_LABELS[parent.serviceType as keyof typeof SHOOT_LABELS] || String(parent.serviceType ?? 'Shoot').replace(/_/g, ' '));

    transaction.create(ref, {
      parentType: input.parentType,
      parentId: input.parentId,
      parentLabel: label || 'Booking',
      ...(input.parentType === 'booking'
        ? { bookingId: input.parentId }
        : { weddingId: input.parentId }),
      customerId: parent.customerId ?? ctx.uid,
      customerName: parent.customerName ?? '',
      customerPhone: parent.customerPhone ?? '',
      kind: input.kind,
      preferredDate: preferred,
      reason: input.reason,
      status: 'open',
      adminResponse: '',
      createdAt: FieldValue.serverTimestamp(),
      resolvedAt: null,
      resolvedByUid: null,
    });

    transaction.update(parentRef, { updatedAt: FieldValue.serverTimestamp() });
    return label;
    });

    // Tell every admin, so this does not sit unseen until someone happens to
    // open the booking.
    await notifyAllAdmins(
      input.kind === 'cancel' ? 'Cancellation request' : 'Date change request',
      `${label || 'A customer'} asked to ${
        input.kind === 'cancel' ? 'cancel' : 'change the date'
      }. Open the dashboard to reply.`,
      {
        type: 'change_request',
        requestId: ref.id,
        parentType: input.parentType,
        parentId: input.parentId,
        ...(input.parentType === 'booking'
          ? { bookingId: input.parentId }
          : { weddingId: input.parentId }),
      },
    ).catch(() => undefined);

    return { success: true, requestId: ref.id };
  },
  { schema: Schema, requireRole: ['customer', 'admin'] },
);
