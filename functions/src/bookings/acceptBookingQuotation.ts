import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { notifyAllAdmins } from '../notifications/send';

const inputSchema = z.object({
  bookingId: z.string().min(1),
  expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
});

export const acceptBookingQuotation = onCall({ region: 'asia-south1' }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in');
  let input: z.infer<typeof inputSchema>;
  try { input = inputSchema.parse(request.data); }
  catch { throw new HttpsError('invalid-argument', 'Invalid input'); }
  const uid = request.auth.uid;
  const ref = db.collection('bookings').doc(input.bookingId);
  const outcome = await db.runTransaction(async transaction => {
    const snap = await transaction.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'Booking not found');
    const booking = snap.data()!;
    if (booking.customerId !== uid) throw new HttpsError('permission-denied', 'Not your booking');
    if (['cancelled', 'declined'].includes(booking.status)) throw new HttpsError('failed-precondition', 'This booking is cancelled or declined');
    const version = booking.quotation?.version ?? 0;
    // Initial quotes remain compatible with old apps; revised terms require a version.
    if ((input.expectedVersion !== undefined && input.expectedVersion !== version) || (input.expectedVersion === undefined && version > 1)) {
      throw new HttpsError('failed-precondition', 'This quotation changed. Open the latest version before accepting; update the app if needed.');
    }
    if (booking.quotation?.status === 'accepted') return { changed: false, version, customerName: booking.customerName };
    if (booking.quotation?.status !== 'sent') throw new HttpsError('failed-precondition', 'Quotation is not ready to accept');
    transaction.update(ref, {
      'quotation.status': 'accepted',
      'quotation.acceptedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { changed: true, version, customerName: booking.customerName };
  });
  if (outcome.changed) await notifyAllAdmins(
    'Quotation accepted',
    `${outcome.customerName ?? 'Customer'} accepted the quotation`,
    { type: 'quotation_accepted', bookingId: input.bookingId },
  );
  return { success: true, version: outcome.version };
});
