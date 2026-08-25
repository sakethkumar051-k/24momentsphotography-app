import { NextRequest, NextResponse } from 'next/server';
import * as crypto from 'crypto';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { fetchRazorpayOrderAmount } from '@/lib/razorpay-order';

const inputSchema = z.object({
  bookingId: z.string().min(1).max(128),
  razorpayPaymentId: z.string().min(1).max(128),
  razorpayOrderId: z.string().min(1).max(128),
  razorpaySignature: z.string().min(1).max(256),
});

function timingSafeEqHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(request: NextRequest) {
  let input: z.infer<typeof inputSchema>;
  try {
    input = inputSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: 'Payment verification is not configured' },
      { status: 500 },
    );
  }

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${input.razorpayOrderId}|${input.razorpayPaymentId}`)
    .digest('hex');

  if (!timingSafeEqHex(expected, input.razorpaySignature)) {
    return NextResponse.json(
      { error: 'Invalid payment signature' },
      { status: 400 },
    );
  }

  const bookingRef = adminDb.collection('bookings').doc(input.bookingId);
  const bookingSnap = await bookingRef.get();
  if (!bookingSnap.exists) {
    return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
  }

  const booking = bookingSnap.data();
  if (!booking || typeof booking.price !== 'number' || booking.price <= 0) {
    return NextResponse.json(
      { error: 'Booking has no price set' },
      { status: 409 },
    );
  }

  if (booking.paymentStatus === 'paid') {
    return NextResponse.json({ success: true, alreadyPaid: true });
  }

  // Bind the signature to THIS booking's outstanding balance order. The HMAC
  // only proves the orderId/paymentId pair is genuine Razorpay data — not
  // that it belongs to this booking. This endpoint is reachable without a
  // session (public pay pages), so the order binding is the real guard.
  // 'failed' is admitted too: a customer retrying the same checkout succeeds
  // after the failure webhook already flipped the status.
  if (
    booking.paymentStatus !== 'requested' &&
    booking.paymentStatus !== 'failed'
  ) {
    return NextResponse.json(
      { error: 'No balance payment is currently requested for this booking' },
      { status: 409 },
    );
  }
  if (booking.paymentOrderId !== input.razorpayOrderId) {
    return NextResponse.json(
      { error: 'This payment does not correspond to the pending request for this booking' },
      { status: 409 },
    );
  }

  // Ledger records what was actually charged for this order (the balance),
  // never the full booking price.
  const advancePaid =
    booking.advance?.status === 'paid' ? (booking.advance.paidAmount ?? 0) : 0;
  const expectedAmount = Math.max(0, (booking.price ?? 0) - advancePaid);

  try {
    const existing = await adminDb
      .collection('payments')
      .where('razorpayOrderId', '==', input.razorpayOrderId)
      .limit(1)
      .get();

    const batch = adminDb.batch();
    batch.update(bookingRef, {
      paymentStatus: 'paid',
      paymentId: input.razorpayPaymentId,
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (!existing.empty) {
      batch.update(existing.docs[0].ref, {
        status: 'paid',
        razorpayPaymentId: input.razorpayPaymentId,
        razorpaySignature: input.razorpaySignature,
        paidAt: FieldValue.serverTimestamp(),
      });
    } else {
      // Fabricating a ledger row (none was written at request time): record
      // the order's authoritative amount when the gateway confirms it —
      // that's what was actually charged. The computed balance is the
      // test-mode fallback.
      const orderAmount = await fetchRazorpayOrderAmount(
        input.razorpayOrderId,
      );
      const paymentRef = adminDb.collection('payments').doc();
      batch.set(paymentRef, {
        bookingId: input.bookingId,
        customerId: booking.customerId,
        amount: orderAmount ?? expectedAmount,
        currency: 'INR',
        razorpayOrderId: input.razorpayOrderId,
        razorpayPaymentId: input.razorpayPaymentId,
        razorpaySignature: input.razorpaySignature,
        status: 'paid',
        failureReason: null,
        createdAt: FieldValue.serverTimestamp(),
        paidAt: FieldValue.serverTimestamp(),
      });
    }

    await batch.commit();
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('verifyPayment error:', err);
    return NextResponse.json(
      { error: 'Payment verification failed' },
      { status: 500 },
    );
  }
}
