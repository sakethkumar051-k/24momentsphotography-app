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
  const advance = booking?.advance;
  if (
    !advance ||
    advance.razorpayOrderId !== input.razorpayOrderId
  ) {
    return NextResponse.json(
      { error: 'Advance order does not match this booking' },
      { status: 409 },
    );
  }

  if (advance.status === 'paid') {
    return NextResponse.json({ success: true, alreadyPaid: true });
  }

  try {
    await bookingRef.update({
      'advance.status': 'paid',
      'advance.paidAmount': advance.amount ?? 0,
      'advance.razorpayPaymentId': input.razorpayPaymentId,
      'advance.paidAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('verifyAdvance error:', err);
    return NextResponse.json(
      { error: 'Advance verification failed' },
      { status: 500 },
    );
  }
}
