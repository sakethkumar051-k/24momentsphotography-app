import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import Razorpay from 'razorpay';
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

    // Round to whole paise — Razorpay rejects non-integer amounts.
    const advanceAmount = Math.round((total * input.percentage) / 100);
    if (advanceAmount <= 0) {
      throw new HttpsError(
        'invalid-argument',
        'Computed advance amount must be greater than zero',
      );
    }

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      throw new HttpsError(
        'failed-precondition',
        'Payment gateway not configured',
      );
    }

    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    // Razorpay receipts must be ≤40 chars; bookingId is 20 chars so this fits.
    const order = await razorpay.orders.create({
      amount: advanceAmount,
      currency: 'INR',
      receipt: `bk_${input.bookingId}_adv`.slice(0, 40),
    });

    await bookingRef.update({
      status: booking.status === 'pending' ? 'confirmed' : booking.status,
      'advance.status': 'requested',
      'advance.percentage': input.percentage,
      'advance.amount': advanceAmount,
      'advance.razorpayOrderId': order.id,
      'advance.requestedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const rupees = (advanceAmount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      booking.customerId,
      'Advance payment requested',
      `Pay ₹${rupees} (${input.percentage}%) to unlock your booking dashboard`,
      { type: 'advance_requested', bookingId: input.bookingId },
    );

    return {
      orderId: order.id,
      amount: advanceAmount,
      percentage: input.percentage,
      currency: 'INR',
    };
  },
);
