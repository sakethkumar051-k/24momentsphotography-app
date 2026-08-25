import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as crypto from 'crypto';
import { z } from 'zod';
import { db } from '../lib/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { sendPushNotification, notifyAllAdmins } from '../notifications/send';

const inputSchema = z.object({
  bookingId: z.string().min(1).max(128),
  razorpayOrderId: z.string().min(1).max(128),
  razorpayPaymentId: z.string().min(1).max(128),
  razorpaySignature: z.string().min(1).max(256),
});

function timingSafeEqHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Callable used by the mobile app to confirm a Razorpay success response.
 * The same verification also runs in the webhook, but calling this makes the
 * client UI update instantly instead of waiting for the webhook round-trip.
 */
export const verifyPaymentSignature = onCall(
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

    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      throw new HttpsError('failed-precondition', 'Razorpay secret missing');
    }

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${input.razorpayOrderId}|${input.razorpayPaymentId}`)
      .digest('hex');

    if (!timingSafeEqHex(expected, input.razorpaySignature)) {
      throw new HttpsError('permission-denied', 'Invalid signature');
    }

    const bookingRef = db.collection('bookings').doc(input.bookingId);
    const bookingSnap = await bookingRef.get();
    if (!bookingSnap.exists) {
      throw new HttpsError('not-found', 'Booking not found');
    }
    const booking = bookingSnap.data()!;
    if (booking.customerId !== request.auth.uid) {
      throw new HttpsError(
        'permission-denied',
        'Only the booking customer can confirm payment',
      );
    }
    if (booking.paymentStatus === 'paid') {
      return { success: true, alreadyPaid: true };
    }

    // Bind the signature to THIS booking's outstanding balance order.
    // The HMAC only proves the orderId/paymentId pair is genuine Razorpay
    // data — not that it belongs to this booking — so without this check a
    // customer could replay a cheap advance/balance order from another
    // booking and mark this one fully paid.
    if (
      booking.paymentStatus !== 'requested' &&
      booking.paymentStatus !== 'failed'
    ) {
      throw new HttpsError(
        'failed-precondition',
        'No balance payment is currently requested for this booking',
      );
    }
    if (booking.paymentOrderId !== input.razorpayOrderId) {
      throw new HttpsError(
        'permission-denied',
        'This payment does not correspond to the pending request for this booking',
      );
    }

    // Ledger records what was actually charged for this order (the balance),
    // never the full booking price.
    const advancePaid =
      booking.advance?.status === 'paid' ? (booking.advance.paidAmount ?? 0) : 0;
    const expectedAmount = Math.max(0, (booking.price ?? 0) - advancePaid);

    const existing = await db
      .collection('payments')
      .where('razorpayOrderId', '==', input.razorpayOrderId)
      .limit(1)
      .get();

    const batch = db.batch();
    batch.update(bookingRef, {
      paymentStatus: 'paid',
      paymentId: input.razorpayPaymentId,
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (!existing.empty) {
      batch.update(existing.docs[0].ref, {
        status: 'paid',
        razorpayPaymentId: input.razorpayPaymentId,
        razorpaySignature: input.razorpaySignature,
        paidAt: FieldValue.serverTimestamp(),
      });
    } else {
      const paymentRef = db.collection('payments').doc();
      batch.set(paymentRef, {
        bookingId: input.bookingId,
        customerId: booking.customerId,
        amount: expectedAmount,
        currency: 'INR',
        razorpayOrderId: input.razorpayOrderId,
        razorpayPaymentId: input.razorpayPaymentId,
        razorpaySignature: input.razorpaySignature,
        status: 'paid',
        failureReason: null,
        createdAt: FieldValue.serverTimestamp(),
        paidAt: FieldValue.serverTimestamp(),
      });
    }

    await batch.commit();

    await sendPushNotification(
      booking.customerId,
      'Payment confirmed',
      'Thank you! Your payment was received',
      { type: 'payment_confirmed', bookingId: input.bookingId },
    );
    await notifyAllAdmins(
      'Payment received',
      `₹${(expectedAmount / 100).toLocaleString('en-IN')} received for booking`,
      { type: 'payment_received', bookingId: input.bookingId },
    );

    return { success: true };
  },
);
