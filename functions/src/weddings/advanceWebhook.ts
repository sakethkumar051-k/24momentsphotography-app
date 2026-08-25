import { onRequest } from 'firebase-functions/v2/https';
import * as crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import {
  sendPushNotification,
  notifyAllAdmins,
} from '../notifications/send';

interface RazorpayPaymentEntity {
  id: string;
  order_id: string;
  amount?: number;
  notes?: Record<string, string>;
  error_description?: string;
}

export const advanceWebhook = onRequest(
  { region: 'asia-south1' },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).send('Method not allowed');
      return;
    }

    try {
      const rawBody =
        (req as unknown as { rawBody?: Buffer }).rawBody?.toString('utf-8') ??
        JSON.stringify(req.body);
      const signature = req.headers['x-razorpay-signature'] as string;
      if (!signature) {
        res.status(400).send('Missing signature');
        return;
      }

      const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
      if (!secret) {
        console.error('RAZORPAY_WEBHOOK_SECRET not configured');
        res.status(500).send('Server misconfigured');
        return;
      }

      const expected = crypto
        .createHmac('sha256', secret)
        .update(rawBody)
        .digest('hex');

      if (
        signature.length !== expected.length ||
        !crypto.timingSafeEqual(
          Buffer.from(signature),
          Buffer.from(expected),
        )
      ) {
        res.status(400).send('Invalid signature');
        return;
      }

      const body = JSON.parse(rawBody);
      const eventType: string = body.event;
      const paymentEntity: RazorpayPaymentEntity | undefined =
        body?.payload?.payment?.entity;

      if (!paymentEntity) {
        res.status(200).send('OK');
        return;
      }

      const orderId = paymentEntity.order_id;
      const paymentId = paymentEntity.id;
      const amount = paymentEntity.amount ?? 0;

      if (eventType === 'payment.captured') {
        // Advance flow
        const weddingSnap = await db
          .collection('weddings')
          .where('advance.razorpayOrderId', '==', orderId)
          .limit(1)
          .get();

        if (!weddingSnap.empty) {
          const weddingDoc = weddingSnap.docs[0];
          const wedding = weddingDoc.data();
          if (wedding.advance?.status === 'paid') {
            res.status(200).send('OK');
            return;
          }
          await weddingDoc.ref.update({
            status: 'active',
            'advance.status': 'paid',
            'advance.paidAmount': amount,
            'advance.razorpayPaymentId': paymentId,
            'advance.paidAt': FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });

          await sendPushNotification(
            wedding.customerId,
            'Advance received',
            'Your dashboard is now unlocked — welcome!',
            { type: 'advance_paid', weddingId: weddingDoc.id },
          );
          await notifyAllAdmins(
            'Advance received',
            `Advance received for ${wedding.customerName ?? 'a customer'}'s wedding`,
            { type: 'advance_paid', weddingId: weddingDoc.id },
          );

          res.status(200).send('OK');
          return;
        }

        // Installment flow. Only wedding installments belong here — booking
        // installments are handled by payment/webhook.ts. Razorpay delivers
        // every captured event to both endpoints, so filter post-fetch.
        const instSnap = await db
          .collection('installments')
          .where('razorpayOrderId', '==', orderId)
          .limit(2)
          .get();
        const instDoc = instSnap.docs.find(
          (d) => typeof d.data().weddingId === 'string',
        );

        if (instDoc) {
          const inst = instDoc.data();
          // Transactional flip: duplicate deliveries are at-least-once, and a
          // plain read-then-batch race would double-increment the wedding's
          // paidInstallmentsCount. Re-read inside the transaction and no-op
          // if another delivery already marked it paid.
          let applied = false;
          await db.runTransaction(async (tx) => {
            const fresh = await tx.get(instDoc.ref);
            if (!fresh.exists) return;
            if (fresh.data()!.status === 'paid') return;
            tx.update(instDoc.ref, {
              status: 'paid',
              razorpayPaymentId: paymentId,
              paidAt: FieldValue.serverTimestamp(),
            });
            tx.update(db.collection('weddings').doc(inst.weddingId), {
              paidInstallmentsCount: FieldValue.increment(1),
              updatedAt: FieldValue.serverTimestamp(),
            });
            applied = true;
          });

          if (applied) {
            const weddingSnap2 = await db
              .collection('weddings')
              .doc(inst.weddingId)
              .get();
            const wedding = weddingSnap2.data();
            if (wedding) {
              await sendPushNotification(
                wedding.customerId,
                `Installment ${inst.installmentNumber} received`,
                'Thank you for your payment',
                {
                  type: 'installment_paid',
                  weddingId: inst.weddingId,
                  installmentId: instDoc.id,
                },
              );
            }
          }
        }
      } else if (eventType === 'payment.failed') {
        // Best-effort: mark failed, don't block idempotency.
        const weddingSnap = await db
          .collection('weddings')
          .where('advance.razorpayOrderId', '==', orderId)
          .limit(1)
          .get();
        if (!weddingSnap.empty) {
          const weddingDoc = weddingSnap.docs[0];
          const wedding = weddingDoc.data();
          await sendPushNotification(
            wedding.customerId,
            'Advance payment failed',
            paymentEntity.error_description || 'Please try again',
            { type: 'advance_requested', weddingId: weddingDoc.id },
          );
        }
      }

      res.status(200).send('OK');
    } catch (err) {
      console.error('advanceWebhook error', err);
      res.status(200).send('OK');
    }
  },
);
