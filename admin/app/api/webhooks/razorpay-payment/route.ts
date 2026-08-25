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

        // Only settle a live request: a row the app created ('created') or
        // one that failed and was retried ('failed'). Anything else
        // (cancelled / superseded) must never mark a booking paid just
        // because its order captured late.
        if (paymentData.status !== 'created' && paymentData.status !== 'failed') {
          await paymentDoc.ref.update({ status: 'stale' });
          console.warn(
            `Capture for ${razorpayOrderId}: row status '${paymentData.status}' is not settleable, marked stale`,
          );
          return new NextResponse('OK');
        }

        // The capture must belong to this booking's outstanding request —
        // otherwise a replayed/foreign order could flip an unrelated booking.
        const bookingSnap = await adminDb
          .collection('bookings')
          .doc(paymentData.bookingId)
          .get();
        const bookingData = bookingSnap.data();
        // 'failed' is admitted too: a customer retrying the same checkout
        // can succeed after the failure webhook already landed.
        if (
          !bookingData ||
          (bookingData.paymentStatus !== 'requested' &&
            bookingData.paymentStatus !== 'failed') ||
          bookingData.paymentOrderId !== razorpayOrderId
        ) {
          await paymentDoc.ref.update({ status: 'stale' });
          console.warn(
            `Capture for ${razorpayOrderId}: no matching open request on booking ${paymentData.bookingId}, marked stale`,
          );
          return new NextResponse('OK');
        }

        // Captured amount must match what was requested, or admins
        // reconcile manually — never auto-settle on a mismatch.
        if (
          typeof paymentData.amount === 'number' &&
          paidAmount !== paymentData.amount
        ) {
          await paymentDoc.ref.update({
            status: 'stale',
            failureReason: `Captured ₹${paidAmount / 100} but ₹${paymentData.amount / 100} was requested`,
          });
          await notifyAllAdmins(
            'Payment amount mismatch',
            `Order ${razorpayOrderId} captured ₹${paidAmount / 100} against a request of ₹${paymentData.amount / 100} — needs review`,
            { type: 'payment_received', bookingId: paymentData.bookingId },
          );
          return new NextResponse('OK');
        }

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
        // Only settle a live advance request — a superseded order capturing
        // late must not unlock the dashboard.
        if (booking.advance?.status !== 'requested') {
          console.warn(
            `Capture for ${razorpayOrderId}: advance status '${booking.advance?.status}' is not settleable, ignoring`,
          );
          return new NextResponse('OK');
        }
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
        const bookingId = inst.bookingId as string;
        // Transactional flip: duplicate deliveries are at-least-once and a
        // read-then-batch race would double-increment paidInstallmentsCount.
        let applied = false;
        await adminDb.runTransaction(async (tx) => {
          const fresh = await tx.get(bookingInst.ref);
          if (!fresh.exists) return;
          if (fresh.data()!.status === 'paid') return;
          tx.update(bookingInst.ref, {
            status: 'paid',
            razorpayPaymentId,
            paidAt: FieldValue.serverTimestamp(),
          });
          tx.update(adminDb.collection('bookings').doc(bookingId), {
            paidInstallmentsCount: FieldValue.increment(1),
            updatedAt: FieldValue.serverTimestamp(),
          });
          applied = true;
        });

        if (applied) {
          const bs = await adminDb.collection('bookings').doc(bookingId).get();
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

        // Delivery order isn't guaranteed: a delayed/retried failure event
        // must never downgrade a captured payment.
        if (paymentData.status === 'paid') return new NextResponse('OK');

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
