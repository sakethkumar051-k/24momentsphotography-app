import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';

const Schema = z.object({
  requestId: z.string().trim().min(1).max(80),
  outcome: z.enum(['approved', 'declined']),
  /** For an approved reschedule: the date actually agreed. */
  newDate: z.string().trim().max(40).optional(),
  message: z.string().trim().max(600).optional().default(''),
});

/**
 * Approve or decline a customer's date-change / cancellation request. Approving
 * a reschedule moves the shoot date on the record itself so the schedule and
 * crew rosters stay truthful.
 */
export const POST = defineFn(
  async (ctx, input) => {
    const reqRef = adminDb.collection('changeRequests').doc(input.requestId);
    const req = await adminDb.runTransaction(async transaction => {
    const reqSnap = await transaction.get(reqRef);
    if (!reqSnap.exists) throw new FnError('Request not found', 404);
    const req = reqSnap.data()!;
    if (req.status !== 'open') {
      throw new FnError('This request was already handled', 409);
    }

    const collectionName =
      req.parentType === 'booking' ? 'bookings' : 'weddings';
    const parentRef = adminDb.collection(collectionName).doc(req.parentId);

    const parentSnap = await transaction.get(parentRef);
    if (!parentSnap.exists) throw new FnError('Record not found', 404);

    if (input.outcome === 'approved') {
      if (req.kind === 'reschedule') {
        const iso = input.newDate ?? null;
        const parsed = iso ? new Date(iso) : null;
        if (!parsed || Number.isNaN(parsed.getTime())) {
          throw new FnError('Set the new date you agreed with the customer', 400);
        }
        if (req.parentType === 'booking') {
          // The inbox only picks a day. Keep the booking's original start time
          // (Indian time) instead of resetting every moved shoot to 9:00 am.
          const rawPrevious = parentSnap.data()?.eventDate;
          const previous = (rawPrevious instanceof Date ? rawPrevious : rawPrevious?.toDate?.()) as Date | undefined;
          const moved = previous && !Number.isNaN(previous.getTime())
            ? new Date(`${parsed.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })}T${previous.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })}:00+05:30`)
            : parsed;
          transaction.update(parentRef,{
            eventDate: Timestamp.fromDate(Number.isNaN(moved.getTime()) ? parsed : moved),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else {
          // Weddings hold their dates on the event documents, so the admin still
          // moves individual functions; we record the agreed date on the wedding
          // for reference rather than guessing which events shift.
          transaction.update(parentRef,{
            rescheduledTo: Timestamp.fromDate(parsed),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      } else {
        transaction.update(parentRef,{
          status: 'cancelled',
          cancelledAt: FieldValue.serverTimestamp(),
          cancellationReason: req.reason ?? 'Customer request',
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }

    transaction.update(reqRef,{
      status: input.outcome,
      adminResponse: input.message,
      resolvedAt: FieldValue.serverTimestamp(),
      resolvedByUid: ctx.uid,
      ...(input.newDate ? { agreedDate: Timestamp.fromDate(new Date(input.newDate)) } : {}),
    });

    return req;
    });

    if (req.customerId) {
      const approved = input.outcome === 'approved';
      const title =
        req.kind === 'cancel'
          ? approved
            ? 'Your booking is cancelled'
            : 'About your cancellation request'
          : approved
            ? 'Your new date is confirmed'
            : 'About your date change';
      const body =
        input.message ||
        (approved
          ? 'The studio has accepted your request.'
          : 'Please call the studio so we can help.');
      await sendPushNotification(req.customerId, title, body, {
        type: 'change_request_resolved',
        requestId: input.requestId,
        parentType: req.parentType,
        parentId: req.parentId,
        ...(req.parentType === 'booking' || req.bookingId
          ? { bookingId: String(req.bookingId || req.parentId) }
          : {}),
        ...(req.parentType === 'wedding' || req.weddingId
          ? { weddingId: String(req.weddingId || req.parentId) }
          : {}),
      }).catch(() => undefined);
    }

    return { success: true };
  },
  { schema: Schema, requireRole: 'admin' },
);
