import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';

const Schema = z.object({
  bookingId: z.string().min(1),
  expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
});

export const POST = defineFn(async (ctx, input) => {
  const ref = adminDb.collection('bookings').doc(input.bookingId);
  const outcome = await adminDb.runTransaction(async transaction => {
    const snap = await transaction.get(ref);
    if (!snap.exists) throw new FnError('Booking not found', 404);
    const booking = snap.data()!;
    const byStudio = ctx.role === 'admin';
    if (booking.customerId !== ctx.uid && !byStudio) throw new FnError('Not your booking', 403);
    if (['cancelled', 'declined'].includes(booking.status)) throw new FnError('This booking is cancelled or declined', 409);
    const version = booking.quotation?.version ?? 0;
    // Older apps did not send a version. They may accept an initial quotation,
    // but must update to review revised terms explicitly before acceptance.
    if ((input.expectedVersion !== undefined && input.expectedVersion !== version) || (input.expectedVersion === undefined && version > 1)) {
      throw new FnError('This quotation changed. Open the latest version before accepting; update the app if needed.', 409);
    }
    if (booking.quotation?.status === 'accepted') return { changed: false, version, customerName: booking.customerName };
    if (booking.quotation?.status !== 'sent') throw new FnError('Quotation is not ready to accept', 409);
    transaction.update(ref, {
      'quotation.status': 'accepted',
      'quotation.acceptedAt': FieldValue.serverTimestamp(),
      // Walk-in customers have no app login; the studio records their agreement.
      ...(byStudio ? { 'quotation.acceptedBy': 'studio', 'quotation.acceptedByUid': ctx.uid } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { changed: true, version, customerName: booking.customerName, byStudio };
  });
  // Only the transaction that performs the transition sends the notice.
  if (outcome.changed && !('byStudio' in outcome && outcome.byStudio)) await notifyAllAdmins(
    'Quotation accepted',
    `${outcome.customerName ?? 'Customer'} accepted the quotation`,
    { type: 'quotation_accepted', bookingId: input.bookingId },
  );
  return { success: true, version: outcome.version };
}, { schema: Schema });
