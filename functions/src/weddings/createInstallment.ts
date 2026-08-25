import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import Razorpay from 'razorpay';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const inputSchema = z.object({
  weddingId: z.string().min(1),
  amount: z.number().int().positive(),
  installmentNumber: z.number().int().positive(),
  dueDate: z.string().optional(),
});

export const createInstallment = onCall(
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

    const weddingSnap = await db
      .collection('weddings')
      .doc(input.weddingId)
      .get();
    if (!weddingSnap.exists) {
      throw new HttpsError('not-found', 'Wedding not found');
    }
    const wedding = weddingSnap.data()!;
    if (wedding.status !== 'active') {
      throw new HttpsError(
        'failed-precondition',
        'Can only add installments once the wedding is active',
      );
    }

    // Cap the request at the remaining balance (mirrors the admin route) so
    // an admin typo can't invoice the customer for more than the contract owes.
    const total = wedding.quotation?.totalAmount ?? null;
    if (total == null) {
      throw new HttpsError(
        'failed-precondition',
        'Wedding has no quotation total set',
      );
    }
    const advancePaid =
      wedding.advance?.status === 'paid' ? (wedding.advance.paidAmount ?? 0) : 0;

    const instSnap = await db
      .collection('installments')
      .where('weddingId', '==', input.weddingId)
      .get();
    let committed = 0;
    let pending = 0;
    instSnap.forEach((d) => {
      const s = d.data().status;
      if (s === 'paid') committed += d.data().amount ?? 0;
      else if (s === 'requested' || s === 'pending')
        pending += d.data().amount ?? 0;
    });
    const balanceLeft = Math.max(0, total - advancePaid - committed - pending);
    if (input.amount > balanceLeft) {
      throw new HttpsError(
        'failed-precondition',
        `Amount exceeds remaining balance (₹${(
          balanceLeft / 100
        ).toLocaleString('en-IN')} left after advance, paid and pending installments)`,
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

    const installmentRef = db.collection('installments').doc();
    const order = await razorpay.orders.create({
      amount: input.amount,
      currency: 'INR',
      receipt: `installment_${installmentRef.id}`,
    });

    await installmentRef.set({
      weddingId: input.weddingId,
      installmentNumber: input.installmentNumber,
      amount: input.amount,
      dueDate: input.dueDate
        ? Timestamp.fromDate(new Date(input.dueDate))
        : null,
      status: 'requested',
      razorpayOrderId: order.id,
      razorpayPaymentId: null,
      paidAt: null,
      createdAt: FieldValue.serverTimestamp(),
    });

    await db.collection('weddings').doc(input.weddingId).update({
      totalInstallments: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const rupees = (input.amount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      wedding.customerId,
      `Installment ${input.installmentNumber} requested`,
      `₹${rupees} is now due`,
      {
        type: 'installment_requested',
        weddingId: input.weddingId,
        installmentId: installmentRef.id,
      },
    );

    return { installmentId: installmentRef.id, orderId: order.id };
  },
);
