import { NextRequest, NextResponse } from 'next/server';
import * as crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { sendPushNotification, notifyAllAdmins } from '@/lib/notifications';

/**
 * Razorpay webhook for booking-side payments. Handles three flows:
 *   - Regular booking balance payments (looked up by `payments.razorpayOrderId`)
 *   - Booking advance payments (looked up by `bookings.advance.razorpayOrderId`)
 *   - Booking installment payments (looked up by `installments.razorpayOrderId`,
 *     filtered for those that have a bookingId)
 *
 * Always returns 200 to Razorpay to avoid retry loops on idempotent
 * conditions; we log the rejection reason to console on the rare error path.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-razorpay-signature');
    if (!signature) {
      return new NextResponse('Missing signature', { status: 400 });
    }

    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      console.error('RAZORPAY_WEBHOOK_SECRET not configured');
      return new NextResponse('Server misconfigured', { status: 500 });
    }

    const expected = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');
    if (
      signature.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    ) {
      return new NextResponse('Invalid signature', { status: 400 });
    }

    const body = JSON.parse(rawBody);
    const eventType: string = body.event;

    if (eventType === 'payment.captured') {
      const paymentEntity = body.payload.payment.entity;
      const razorpayOrderId: string = paymentEntity.order_id;
      const razorpayPaymentId: string = paymentEntity.id;
      const paidAmount: number = paymentEntity.amount ?? 0;

      // 1. Regular booking balance payment.
      const paymentsSnap = await adminDb
        .collection('payments')
        .where('razorpayOrderId', '==', razorpayOrderId)
        .limit(1)
        .get();

      if (!paymentsSnap.empty) {
        const paymentDoc = paymentsSnap.docs[0];
        const paymentData = paymentDoc.data();
        if (paymentData.status === 'paid') return new NextResponse('OK');

        const batch = adminDb.batch();
        batch.update(paymentDoc.ref, {
          status: 'paid',
          razorpayPaymentId,
          razorpaySignature: signature,
          paidAt: FieldValue.serverTimestamp(),
        });
        batch.update(adminDb.collection('bookings').doc(paymentData.bookingId), {
          paymentStatus: 'paid',
          paymentId: razorpayPaymentId,
          updatedAt: FieldValue.serverTimestamp(),
        });
        await batch.commit();

        await sendPushNotification(
          paymentData.customerId,
          'Payment confirmed',
          'Thank you! Your payment was received',
          { type: 'payment_confirmed', bookingId: paymentData.bookingId },
        );
        await notifyAllAdmins(
          'Payment received',
          `₹${paymentData.amount / 100} received for booking`,
          { type: 'payment_received', bookingId: paymentData.bookingId },
        );

        return new NextResponse('OK');
      }

      // 2. Booking advance.
      const advanceSnap = await adminDb
        .collection('bookings')
        .where('advance.razorpayOrderId', '==', razorpayOrderId)
        .limit(1)
        .get();
      if (!advanceSnap.empty) {
        const bookingDoc = advanceSnap.docs[0];
        const booking = bookingDoc.data();
        if (booking.advance?.status === 'paid') return new NextResponse('OK');
        await bookingDoc.ref.update({
          'advance.status': 'paid',
          'advance.paidAmount': paidAmount,
          'advance.razorpayPaymentId': razorpayPaymentId,
          'advance.paidAt': FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        await sendPushNotification(
          booking.customerId,
          'Advance received',
          'Your booking dashboard is now unlocked.',
          { type: 'advance_paid', bookingId: bookingDoc.id },
        );
        await notifyAllAdmins(
          'Advance received',
          `Advance received from ${booking.customerName ?? 'a customer'}`,
          { type: 'advance_paid', bookingId: bookingDoc.id },
        );
        return new NextResponse('OK');
      }

      // 3. Booking installment.
      const instSnap = await adminDb
        .collection('installments')
        .where('razorpayOrderId', '==', razorpayOrderId)
        .limit(2)
        .get();
      const bookingInst = instSnap.docs.find(
        (d) => typeof d.data().bookingId === 'string',
      );
      if (bookingInst) {
        const inst = bookingInst.data();
        if (inst.status === 'paid') return new NextResponse('OK');
        const bookingId = inst.bookingId as string;
        const batch = adminDb.batch();
        batch.update(bookingInst.ref, {
          status: 'paid',
          razorpayPaymentId,
          paidAt: FieldValue.serverTimestamp(),
        });
        const bookingRef = adminDb.collection('bookings').doc(bookingId);
        batch.update(bookingRef, {
          paidInstallmentsCount: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
        await batch.commit();

        const bs = await bookingRef.get();
        const booking = bs.data();
        if (booking) {
          await sendPushNotification(
            booking.customerId,
            `Installment ${inst.installmentNumber} received`,
            'Thank you for your payment',
            {
              type: 'installment_paid',
              bookingId,
              installmentId: bookingInst.id,
            },
          );
        }
        return new NextResponse('OK');
      }

      console.error(
        `No matching payment / advance / installment for order ${razorpayOrderId}`,
      );
    } else if (eventType === 'payment.failed') {
      const paymentEntity = body.payload.payment.entity;
      const razorpayOrderId: string = paymentEntity.order_id;
      const failureReason: string =
        paymentEntity.error_description || 'Payment failed';

      const paymentsSnap = await adminDb
        .collection('payments')
        .where('razorpayOrderId', '==', razorpayOrderId)
        .limit(1)
        .get();
      if (!paymentsSnap.empty) {
        const paymentDoc = paymentsSnap.docs[0];
        const paymentData = paymentDoc.data();
        await paymentDoc.ref.update({
          status: 'failed',
          failureReason,
        });
        await adminDb
          .collection('bookings')
          .doc(paymentData.bookingId)
          .update({
            paymentStatus: 'failed',
            updatedAt: FieldValue.serverTimestamp(),
          });
        await sendPushNotification(
          paymentData.customerId,
          'Payment failed',
          'Payment failed — please try again',
          { type: 'payment_request', bookingId: paymentData.bookingId },
        );
      }
    }

    return new NextResponse('OK');
  } catch (err) {
    console.error('razorpay-payment webhook error', err);
    return new NextResponse('OK');
  }
}
