import { onRequest } from 'firebase-functions/v2/https';
import * as crypto from 'crypto';
import { db } from '../lib/admin';
import { FieldValue } from 'firebase-admin/firestore';
import { sendPushNotification, notifyAllAdmins } from '../notifications/send';

export const handlePaymentWebhook = onRequest(
  { region: 'asia-south1' },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).send('Method not allowed');
      return;
    }

    try {
      const rawBody = (req as any).rawBody?.toString('utf-8') ?? JSON.stringify(req.body);
      const signature = req.headers['x-razorpay-signature'] as string;

      if (!signature) {
        res.status(400).send('Missing signature');
        return;
      }

      const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
      if (!webhookSecret) {
        console.error('RAZORPAY_WEBHOOK_SECRET not configured');
        res.status(500).send('Server misconfigured');
        return;
      }

      const expectedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(rawBody)
        .digest('hex');

      if (
        signature.length !== expectedSignature.length ||
        !crypto.timingSafeEqual(
          Buffer.from(signature),
          Buffer.from(expectedSignature),
        )
      ) {
        res.status(400).send('Invalid signature');
        return;
      }

      const body = JSON.parse(rawBody);
      const eventType = body.event;

      if (eventType === 'payment.captured') {
        const paymentEntity = body.payload.payment.entity;
        const razorpayOrderId = paymentEntity.order_id;
        const razorpayPaymentId = paymentEntity.id;
        const paidAmount = paymentEntity.amount ?? 0;

        const paymentsSnap = await db
          .collection('payments')
          .where('razorpayOrderId', '==', razorpayOrderId)
          .limit(1)
          .get();

        if (!paymentsSnap.empty) {
          const paymentDoc = paymentsSnap.docs[0];
          const paymentData = paymentDoc.data();

          if (paymentData.status === 'paid') {
            res.status(200).send('OK');
            return;
          }

          // Only settle a live request: a row the app created ('created') or
          // one that failed and was retried ('failed'). Anything else
          // (cancelled / superseded) must never mark a booking paid just
          // because its order captured late.
          if (
            paymentData.status !== 'created' &&
            paymentData.status !== 'failed'
          ) {
            await paymentDoc.ref.update({ status: 'stale' });
            console.warn(
              `Capture for ${razorpayOrderId}: row status '${paymentData.status}' is not settleable, marked stale`,
            );
            res.status(200).send('OK');
            return;
          }

          // The capture must belong to this booking's outstanding request —
          // otherwise a replayed/foreign order could flip an unrelated booking.
          const bookingSnap = await db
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
            res.status(200).send('OK');
            return;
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
            res.status(200).send('OK');
            return;
          }

          const batch = db.batch();

          batch.update(paymentDoc.ref, {
            status: 'paid',
            razorpayPaymentId,
            razorpaySignature: signature,
            paidAt: FieldValue.serverTimestamp(),
          });

          batch.update(db.collection('bookings').doc(paymentData.bookingId), {
            paymentStatus: 'paid',
            paymentId: razorpayPaymentId,
            updatedAt: FieldValue.serverTimestamp(),
          });

          await batch.commit();

          await sendPushNotification(
            paymentData.customerId,
            'Payment confirmed',
            'Thank you! Your payment was received',
            { type: 'payment_confirmed', bookingId: paymentData.bookingId }
          );

          await notifyAllAdmins(
            'Payment received',
            `₹${paymentData.amount / 100} received for booking`,
            { type: 'payment_received', bookingId: paymentData.bookingId },
          );

          res.status(200).send('OK');
          return;
        }

        // Fallback: this order may correspond to a booking advance payment.
        // Booking advances live on the booking doc itself (no `payments` row).
        const advanceSnap = await db
          .collection('bookings')
          .where('advance.razorpayOrderId', '==', razorpayOrderId)
          .limit(1)
          .get();

        if (!advanceSnap.empty) {
          const bookingDoc = advanceSnap.docs[0];
          const booking = bookingDoc.data();
          if (booking.advance?.status === 'paid') {
            res.status(200).send('OK');
            return;
          }
          // Only settle a live advance request — a superseded order capturing
          // late must not unlock the dashboard.
          if (booking.advance?.status !== 'requested') {
            console.warn(
              `Capture for ${razorpayOrderId}: advance status '${booking.advance?.status}' is not settleable, ignoring`,
            );
            res.status(200).send('OK');
            return;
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

          res.status(200).send('OK');
          return;
        }

        // Fallback: booking installment payment. We accept the wedding
        // installments handler in advanceWebhook.ts for wedding-side ones, and
        // pick up booking-side ones here. Filter by bookingId post-fetch to
        // avoid needing a composite index on (razorpayOrderId, bookingId).
        const instSnap = await db
          .collection('installments')
          .where('razorpayOrderId', '==', razorpayOrderId)
          .limit(2)
          .get();
        const bookingInst = instSnap.docs.find(
          (d) => typeof d.data().bookingId === 'string',
        );
        if (bookingInst) {
          const instDoc = bookingInst;
          const inst = instDoc.data();
          const bookingId = inst.bookingId as string;
          // Transactional flip: duplicate webhook deliveries are at-least-once
          // and a read-then-batch race would double-increment
          // paidInstallmentsCount. Re-read inside the transaction.
          let applied = false;
          await db.runTransaction(async (tx) => {
            const fresh = await tx.get(instDoc.ref);
            if (!fresh.exists) return;
            if (fresh.data()!.status === 'paid') return;
            tx.update(instDoc.ref, {
              status: 'paid',
              razorpayPaymentId,
              paidAt: FieldValue.serverTimestamp(),
            });
            tx.update(db.collection('bookings').doc(bookingId), {
              paidInstallmentsCount: FieldValue.increment(1),
              updatedAt: FieldValue.serverTimestamp(),
            });
            applied = true;
          });

          if (applied) {
            const bookingSnap = await db.collection('bookings').doc(bookingId).get();
            const booking = bookingSnap.data();
            if (booking) {
              await sendPushNotification(
                booking.customerId,
                `Installment ${inst.installmentNumber} received`,
                'Thank you for your payment',
                {
                  type: 'installment_paid',
                  bookingId,
                  installmentId: instDoc.id,
                },
              );
            }
          }
          res.status(200).send('OK');
          return;
        }

        console.error(`No matching payment or advance for order ${razorpayOrderId}`);
      } else if (eventType === 'payment.failed') {
        const paymentEntity = body.payload.payment.entity;
        const razorpayOrderId = paymentEntity.order_id;
        const failureReason = paymentEntity.error_description || 'Payment failed';

        const paymentsSnap = await db
          .collection('payments')
          .where('razorpayOrderId', '==', razorpayOrderId)
          .limit(1)
          .get();

        if (!paymentsSnap.empty) {
          const paymentDoc = paymentsSnap.docs[0];
          const paymentData = paymentDoc.data();

          // Delivery order isn't guaranteed: a delayed/retried failure event
          // for an earlier attempt must never downgrade a captured payment.
          if (paymentData.status === 'paid') {
            res.status(200).send('OK');
            return;
          }

          await paymentDoc.ref.update({
            status: 'failed',
            failureReason,
          });

          await db.collection('bookings').doc(paymentData.bookingId).update({
            paymentStatus: 'failed',
            updatedAt: FieldValue.serverTimestamp(),
          });

          await sendPushNotification(
            paymentData.customerId,
            'Payment failed',
            'Payment failed — please try again',
            { type: 'payment_request', bookingId: paymentData.bookingId }
          );
        }
      }

      res.status(200).send('OK');
    } catch (error) {
      console.error('Webhook processing error:', error);
      res.status(200).send('OK');
    }
  }
);
