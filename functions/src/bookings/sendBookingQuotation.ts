import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const lineItemSchema = z.object({
  label: z.string().min(1).max(120),
  amount: z.number().int().nonnegative(),
});

const inputSchema = z.object({
  bookingId: z.string().min(1),
  lineItems: z.array(lineItemSchema).min(1).max(32),
  notes: z.string().max(4000).default(''),
});

export const sendBookingQuotation = onCall(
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

    const totalAmount = input.lineItems.reduce(
      (sum, li) => sum + li.amount,
      0,
    );

    const bookingRef = db.collection('bookings').doc(input.bookingId);
    const outcome = await db.runTransaction(async transaction => {
    const bookingSnap = await transaction.get(bookingRef);
    if (!bookingSnap.exists) {
      throw new HttpsError('not-found', 'Booking not found');
    }
    const booking = bookingSnap.data()!;
    const currentQuotationStatus = booking.quotation?.status ?? 'draft';
    if (
      currentQuotationStatus !== 'draft' &&
      currentQuotationStatus !== 'sent' &&
      currentQuotationStatus !== 'rejected' &&
      currentQuotationStatus !== 'revised'
    ) {
      throw new HttpsError(
        'failed-precondition',
        `Cannot send quotation when status is ${currentQuotationStatus}`,
      );
    }

    const nextVersion = (booking.quotation?.version ?? 0) + 1;

    transaction.update(bookingRef, {
      'quotation.status': 'sent',
      'quotation.totalAmount': totalAmount,
      'quotation.lineItems': input.lineItems,
      'quotation.notes': input.notes,
      'quotation.version': nextVersion,
      'quotation.sentAt': FieldValue.serverTimestamp(),
      'quotation.acceptedAt': null,
      // A revised quote replaces the old price, so an earlier discount no longer applies.
      'quotation.discount': null,
      price: totalAmount,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { customerId: booking.customerId, nextVersion };
    });

    await sendPushNotification(
      outcome.customerId,
      'Quotation ready',
      'Your booking quotation is ready to review',
      { type: 'quotation_sent', bookingId: input.bookingId },
    );

    return { success: true, version: outcome.nextVersion, totalAmount };
  },
);
