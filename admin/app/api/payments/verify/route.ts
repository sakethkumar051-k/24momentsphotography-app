import { NextRequest, NextResponse } from 'next/server';
import * as crypto from 'crypto';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';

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
      const paymentRef = adminDb.collection('payments').doc();
      batch.set(paymentRef, {
        bookingId: input.bookingId,
        customerId: booking.customerId,
        amount: booking.price,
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
