import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import Razorpay from 'razorpay';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const inputSchema = z.object({
  bookingId: z.string().min(1),
  amount: z.number().int().positive(),
  installmentNumber: z.number().int().positive(),
  dueDate: z.string().optional(),
});

export const createBookingInstallment = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }

    const callerSnap = await db
      .collection('users')
      .doc(request.auth.uid)
      .get();
    if (callerSnap.data()?.role !== 'admin') {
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
    // Installments are only meaningful after the V2 advance flow is complete.
    if (booking.advance?.status !== 'paid') {
      throw new HttpsError(
        'failed-precondition',
        'Customer must pay the advance before installments can be added',
      );
    }
    if (input.amount <= 0) {
      throw new HttpsError('invalid-argument', 'Amount must be positive');
    }
    // Don't let the studio over-collect: balance = total - advance - already-paid installments.
    const total = booking.price ?? booking.quotation?.totalAmount ?? 0;
    const advancePaid = booking.advance?.paidAmount ?? 0;
    const installmentsSnap = await db
      .collection('installments')
      .where('bookingId', '==', input.bookingId)
      .get();
    const installmentsPaid = installmentsSnap.docs
      .map((d) => d.data() as { amount: number; status: string })
      .filter((d) => d.status === 'paid')
      .reduce((sum, d) => sum + (d.amount ?? 0), 0);
    const installmentsPending = installmentsSnap.docs
      .map((d) => d.data() as { amount: number; status: string })
      .filter((d) => d.status === 'requested' || d.status === 'pending')
      .reduce((sum, d) => sum + (d.amount ?? 0), 0);
    const balanceLeft = total - advancePaid - installmentsPaid - installmentsPending;
    if (input.amount > balanceLeft) {
      throw new HttpsError(
        'invalid-argument',
        `Amount exceeds remaining balance (₹${balanceLeft / 100})`,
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
      receipt: `binst_${installmentRef.id}`.slice(0, 40),
    });

    await installmentRef.set({
      bookingId: input.bookingId,
      parentType: 'booking',
      parentId: input.bookingId,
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

    await bookingRef.update({
      totalInstallments: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const rupees = (input.amount / 100).toLocaleString('en-IN');
    await sendPushNotification(
      booking.customerId,
      `Installment ${input.installmentNumber} requested`,
      `₹${rupees} is now due`,
      {
        type: 'installment_requested',
        bookingId: input.bookingId,
        installmentId: installmentRef.id,
      },
    );

    return { installmentId: installmentRef.id, orderId: order.id };
  },
);
