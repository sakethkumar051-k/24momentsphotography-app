import { NextRequest, NextResponse } from 'next/server';
import * as crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { sendPushNotification, notifyAllAdmins } from '@/lib/notifications';

interface RazorpayPaymentEntity {
  id: string;
  order_id: string;
  amount?: number;
  notes?: Record<string, string>;
  error_description?: string;
}

/**
 * Razorpay webhook for wedding-side payments. Mirrors the original
 * functions/src/weddings/advanceWebhook.ts: handles wedding advance and
 * wedding installments. Booking-side payments live in razorpay-payment.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-razorpay-signature');
    if (!signature) {
      return new NextResponse('Missing signature', { status: 400 });
    }

    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) {
      console.error('RAZORPAY_WEBHOOK_SECRET not configured');
      return new NextResponse('Server misconfigured', { status: 500 });
    }

    const expected = crypto
      .createHmac('sha256', secret)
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
    const paymentEntity: RazorpayPaymentEntity | undefined =
      body?.payload?.payment?.entity;
    if (!paymentEntity) return new NextResponse('OK');

    const orderId = paymentEntity.order_id;
    const paymentId = paymentEntity.id;
    const amount = paymentEntity.amount ?? 0;

    if (eventType === 'payment.captured') {
      // 1. Wedding advance.
      const weddingSnap = await adminDb
        .collection('weddings')
        .where('advance.razorpayOrderId', '==', orderId)
        .limit(1)
        .get();
      if (!weddingSnap.empty) {
        const weddingDoc = weddingSnap.docs[0];
        const wedding = weddingDoc.data();
        if (wedding.advance?.status === 'paid') return new NextResponse('OK');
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
        return new NextResponse('OK');
      }

      // 2. Wedding installment.
      const instSnap = await adminDb
        .collection('installments')
        .where('razorpayOrderId', '==', orderId)
        .limit(2)
        .get();
      const weddingInst = instSnap.docs.find(
        (d) => typeof d.data().weddingId === 'string',
      );
      if (weddingInst) {
        const inst = weddingInst.data();
        if (inst.status === 'paid') return new NextResponse('OK');
        const batch = adminDb.batch();
        batch.update(weddingInst.ref, {
          status: 'paid',
          razorpayPaymentId: paymentId,
          paidAt: FieldValue.serverTimestamp(),
        });
        const weddingRef = adminDb.collection('weddings').doc(inst.weddingId);
        batch.update(weddingRef, {
          paidInstallmentsCount: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        });
        await batch.commit();

        const ws = await weddingRef.get();
        const wedding = ws.data();
        if (wedding) {
          await sendPushNotification(
            wedding.customerId,
            `Installment ${inst.installmentNumber} received`,
            'Thank you for your payment',
            {
              type: 'installment_paid',
              weddingId: inst.weddingId,
              installmentId: weddingInst.id,
            },
          );
        }
      }
    } else if (eventType === 'payment.failed') {
      const wedSnap = await adminDb
        .collection('weddings')
        .where('advance.razorpayOrderId', '==', orderId)
        .limit(1)
        .get();
      if (!wedSnap.empty) {
        const wedding = wedSnap.docs[0].data();
        await sendPushNotification(
          wedding.customerId,
          'Advance payment failed',
          paymentEntity.error_description || 'Please try again',
          { type: 'advance_requested', weddingId: wedSnap.docs[0].id },
        );
      }
    }

    return new NextResponse('OK');
  } catch (err) {
    console.error('razorpay-advance webhook error', err);
    return new NextResponse('OK');
  }
}
