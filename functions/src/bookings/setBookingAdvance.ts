import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const inputSchema = z.object({
  bookingId: z.string().min(1),
  percentage: z.number().int().min(1).max(100),
});

export const setBookingAdvance = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }

    const callerDoc = await db
      .collection('users')
      .doc(request.auth.uid)
      .get();
    if (callerDoc.data()?.role !== 'admin') {
      throw new HttpsError('permission-denied', 'Admin only');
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
    if (booking.quotation?.status !== 'accepted') {
      throw new HttpsError(
        'failed-precondition',
        'Customer must accept the quotation first',
      );
    }
    const total = booking.quotation?.totalAmount;
    if (!total || total <= 0) {
      throw new HttpsError(
        'failed-precondition',
        'Quotation total is missing',
      );
    }

    const advanceAmount = Math.round((total * input.percentage) / 100);
    if (advanceAmount <= 0) {
      throw new HttpsError(
        'invalid-argument',
        'Computed advance amount must be greater than zero',
      );
    }

    await bookingRef.update({
      status: booking.status === 'pending' ? 'confirmed' : booking.status,
      'advance.status': 'requested',
      'advance.percentage': input.percentage,
      'advance.amount': advanceAmount,
      'advance.razorpayOrderId': null,
      'advance.requestedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const rupees = (advanceAmount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      booking.customerId,
      'Cash advance due',
      `Please pay ₹${rupees} in cash at the studio (${input.percentage}%) to confirm your photography session.`,
      { type: 'advance_requested', bookingId: input.bookingId },
    );

    return {
      amount: advanceAmount,
      percentage: input.percentage,
      currency: 'INR',
    };
  },
);
