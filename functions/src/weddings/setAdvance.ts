import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import Razorpay from 'razorpay';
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
    const weddingSnap = await weddingRef.get();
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

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      throw new HttpsError(
        'failed-precondition',
        'Payment gateway not configured',
      );
    }

    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const order = await razorpay.orders.create({
      amount: input.advanceAmount,
      currency: 'INR',
      receipt: `wedding_${input.weddingId}_advance`,
    });

    await weddingRef.update({
      status: 'advance_pending',
      'advance.status': 'requested',
      'advance.amount': input.advanceAmount,
      'advance.razorpayOrderId': order.id,
      'advance.requestedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const rupees = (input.advanceAmount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      wedding.customerId,
      'Advance payment requested',
      `Please pay ₹${rupees} to confirm your wedding`,
      { type: 'advance_requested', weddingId: input.weddingId },
    );

    return {
      orderId: order.id,
      amount: input.advanceAmount,
      currency: 'INR',
    };
  },
);
