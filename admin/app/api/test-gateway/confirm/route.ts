import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { sendPushNotification, notifyAllAdmins } from '@/lib/notifications';
import { isTestOrderId, isTestGatewayMode } from '@/lib/payment-gateway';

/**
 * Simulates a successful Razorpay webhook for an `order_test_…` order. Mirrors
 * the four lookup paths the real webhooks use (booking balance / booking
 * advance / wedding advance / installments) and applies the same Firestore
 * mutations + notifications.
 *
 * No-op (and refuses) for non-test orders, so production traffic never goes
 * through this path.
 */

const Schema = z.object({
  orderId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    /* empty */
  }
  const parsed = Schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  }
  const orderId = parsed.data.orderId;
  // Hard production gate: this endpoint only exists for credential-less
  // staging deployments (the same condition that mints order_test_ ids). Any
  // deployment with live PayU/Razorpay credentials refuses unconditionally,
  // so the anonymous route can never flip real money state.
  if (!isTestGatewayMode()) {
    return NextResponse.json(
      { error: 'Test gateway is not available on this deployment.' },
      { status: 403 },
    );
  }
  if (!isTestOrderId(orderId)) {
    return NextResponse.json(
      {
        error:
          'Refusing to confirm — only test orders (order_test_…) are accepted here.',
      },
      { status: 400 },
    );
  }

  const paymentId = `pay_test_${Date.now()}`;
  let matched: string | null = null;

  // 1. Booking balance payment.
  const paymentsSnap = await adminDb
    .collection('payments')
    .where('razorpayOrderId', '==', orderId)
    .limit(1)
    .get();
  if (!paymentsSnap.empty) {
    const paymentDoc = paymentsSnap.docs[0];
    const paymentData = paymentDoc.data();
    if (paymentData.status !== 'paid') {
      const batch = adminDb.batch();
      batch.update(paymentDoc.ref, {
        status: 'paid',
        razorpayPaymentId: paymentId,
        razorpaySignature: 'test-signature',
        paidAt: FieldValue.serverTimestamp(),
      });
      batch.update(adminDb.collection('bookings').doc(paymentData.bookingId), {
        paymentStatus: 'paid',
        paymentId,
        updatedAt: FieldValue.serverTimestamp(),
      });
      await batch.commit();
      await sendPushNotification(
        paymentData.customerId,
        'Payment confirmed (test)',
        'Test payment recorded',
        { type: 'payment_confirmed', bookingId: paymentData.bookingId },
      );
      await notifyAllAdmins(
        'Test payment received',
        `₹${paymentData.amount / 100} (test) for booking`,
        { type: 'payment_received', bookingId: paymentData.bookingId },
      );
    }
    matched = 'booking_balance';
  }

  // 2. Booking advance.
  if (!matched) {
    const advSnap = await adminDb
      .collection('bookings')
      .where('advance.razorpayOrderId', '==', orderId)
      .limit(1)
      .get();
    if (!advSnap.empty) {
      const bookingDoc = advSnap.docs[0];
      const booking = bookingDoc.data();
      if (booking.advance?.status !== 'paid') {
        await bookingDoc.ref.update({
          'advance.status': 'paid',
          'advance.paidAmount': booking.advance?.amount ?? 0,
          'advance.razorpayPaymentId': paymentId,
          'advance.paidAt': FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        await sendPushNotification(
          booking.customerId,
          'Advance received (test)',
          'Your booking dashboard is now unlocked.',
          { type: 'advance_paid', bookingId: bookingDoc.id },
        );
        await notifyAllAdmins(
          'Test advance received',
          `Test advance from ${booking.customerName ?? 'a customer'}`,
          { type: 'advance_paid', bookingId: bookingDoc.id },
        );
      }
      matched = 'booking_advance';
    }
  }

  // 3. Wedding advance.
  if (!matched) {
    const wedSnap = await adminDb
      .collection('weddings')
      .where('advance.razorpayOrderId', '==', orderId)
      .limit(1)
      .get();
    if (!wedSnap.empty) {
      const weddingDoc = wedSnap.docs[0];
      const wedding = weddingDoc.data();
      if (wedding.advance?.status !== 'paid') {
        await weddingDoc.ref.update({
          status: 'active',
          'advance.status': 'paid',
          'advance.paidAmount': wedding.advance?.amount ?? 0,
          'advance.razorpayPaymentId': paymentId,
          'advance.paidAt': FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        await sendPushNotification(
          wedding.customerId,
          'Advance received (test)',
          'Your dashboard is now unlocked.',
          { type: 'advance_paid', weddingId: weddingDoc.id },
        );
        await notifyAllAdmins(
          'Test wedding advance received',
          `Test advance for ${wedding.customerName ?? 'a customer'}'s wedding`,
          { type: 'advance_paid', weddingId: weddingDoc.id },
        );
      }
      matched = 'wedding_advance';
    }
  }

  // 4. Installment (booking or wedding).
  if (!matched) {
    const instSnap = await adminDb
      .collection('installments')
      .where('razorpayOrderId', '==', orderId)
      .limit(2)
      .get();
    const instDoc = instSnap.docs[0];
    if (instDoc) {
      const inst = instDoc.data();
      if (inst.status !== 'paid') {
        const batch = adminDb.batch();
        batch.update(instDoc.ref, {
          status: 'paid',
          razorpayPaymentId: paymentId,
          paidAt: FieldValue.serverTimestamp(),
        });
        const parentColl = inst.bookingId ? 'bookings' : 'weddings';
        const parentId = inst.bookingId ?? inst.weddingId;
        if (parentId) {
          batch.update(adminDb.collection(parentColl).doc(parentId), {
            paidInstallmentsCount: FieldValue.increment(1),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        await batch.commit();

        if (parentId) {
          const ps = await adminDb
            .collection(parentColl)
            .doc(parentId)
            .get();
          const parent = ps.data();
          if (parent) {
            await sendPushNotification(
              parent.customerId,
              `Installment ${inst.installmentNumber} received (test)`,
              'Test installment recorded',
              {
                type: 'installment_paid',
                ...(inst.bookingId
                  ? { bookingId: inst.bookingId }
                  : { weddingId: inst.weddingId }),
                installmentId: instDoc.id,
              },
            );
          }
        }
      }
      matched = inst.bookingId
        ? 'booking_installment'
        : 'wedding_installment';
    }
  }

  if (!matched) {
    return NextResponse.json(
      { error: `No matching test order: ${orderId}` },
      { status: 404 },
    );
  }
  return NextResponse.json({
    success: true,
    matched,
    paymentId,
    test: true,
  });
}
