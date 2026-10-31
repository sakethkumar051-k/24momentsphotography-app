import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const inputSchema = z.object({
  weddingId: z.string().min(1),
  advanceAmount: z.number().int().positive(),
});

export const setAdvance = onCall(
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

    const weddingRef = db.collection('weddings').doc(input.weddingId);
    const customerId = await db.runTransaction(async transaction => {
    const weddingSnap = await transaction.get(weddingRef);
    if (!weddingSnap.exists) {
      throw new HttpsError('not-found', 'Wedding not found');
    }
    const wedding = weddingSnap.data()!;
    if (wedding.status !== 'quotation_accepted') {
      throw new HttpsError(
        'failed-precondition',
        'Quotation must be accepted first',
      );
    }
    const total = wedding.quotation?.totalAmount;
    if (!total || input.advanceAmount > total) {
      throw new HttpsError(
        'invalid-argument',
        'Advance cannot exceed the quotation total',
      );
    }

    transaction.update(weddingRef,{
      status: 'advance_pending',
      'advance.status': 'requested',
      'advance.amount': input.advanceAmount,
      'advance.razorpayOrderId': null,
      'advance.requestedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return wedding.customerId as string;
    });

    const rupees = (input.advanceAmount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      customerId,
      'Cash advance due',
      `Please pay ₹${rupees} in cash at the studio to confirm your wedding.`,
      { type: 'advance_requested', weddingId: input.weddingId },
    );

    return {
      amount: input.advanceAmount,
      currency: 'INR',
    };
  },
);
