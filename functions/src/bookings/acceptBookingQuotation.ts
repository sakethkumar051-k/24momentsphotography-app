import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { notifyAllAdmins } from '../notifications/send';

const inputSchema = z.object({
  bookingId: z.string().min(1),
});

export const acceptBookingQuotation = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }

    let input: z.infer<typeof inputSchema>;
    try {
      input = inputSchema.parse(request.data);
    } catch {
      throw new HttpsError('invalid-argument', 'Invalid input');
    }

    const bookingRef = db.collection('bookings').doc(input.bookingId);
    const bookingSnap = await bookingRef.get();
    if (!bookingSnap.exists) {
      throw new HttpsError('not-found', 'Booking not found');
    }
    const booking = bookingSnap.data()!;
    if (booking.customerId !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Not your booking');
    }
    if (booking.quotation?.status !== 'sent') {
      throw new HttpsError(
        'failed-precondition',
        'Quotation is not ready to accept',
      );
    }

    await bookingRef.update({
      'quotation.status': 'accepted',
      'quotation.acceptedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await notifyAllAdmins(
      'Quotation accepted',
      `${booking.customerName ?? 'Customer'} accepted the quotation`,
      { type: 'quotation_accepted', bookingId: input.bookingId },
    );

    return { success: true };
  },
);
