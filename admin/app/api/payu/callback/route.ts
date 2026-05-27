import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { sendPushNotification } from '@/lib/notifications';
import { verifyPayUCallback } from '@/lib/payu';
import { resolvePayUOrder } from '@/lib/payu-resolver';
import { applyPayUSuccess } from '@/lib/payu-apply';

/**
 * PayU posts back here (as the customer's browser, not server-to-server)
 * with the payment result. We verify the response hash, look up the entity
 * by txnid, apply the same Firestore mutations the Razorpay webhook would,
 * then 303-redirect the browser to a small success/failure landing page.
 *
 * Both `surl` and `furl` point at this same route — `body.status` tells us
 * which path PayU took.
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const formData = await req.formData();
  const body: Record<string, string> = {};
  formData.forEach((v, k) => {
    body[k] = typeof v === 'string' ? v : '';
  });

  const verified = verifyPayUCallback(body);
  if (!verified.ok) {
    console.warn('payu callback verify failed:', verified.reason, body);
    return redirectResult(req, {
      ok: false,
      reason: verified.reason,
      txnid: body.txnid ?? null,
    });
  }

  const txnid = body.txnid;
  const status = (body.status ?? '').toLowerCase();
  const isSuccess = status === 'success';
  const order = await resolvePayUOrder(txnid);
  if (!order) {
    console.warn('payu callback: no entity found for txnid', txnid);
    return redirectResult(req, {
      ok: false,
      reason: 'Order not found',
      txnid,
    });
  }

  const paymentId = body.mihpayid ?? body.payuMoneyId ?? `payu_${txnid}`;

  if (!isSuccess) {
    // Best-effort: mark booking balance as failed (others stay 'requested').
    if (order.kind === 'booking_balance') {
      await order.ref.update({
        status: 'failed',
        failureReason: body.error_Message ?? body.error ?? 'Payment failed',
      });
      const parentSnap = await order.parentRef.get();
      const booking = parentSnap.data();
      if (booking) {
        await order.parentRef.update({
          paymentStatus: 'failed',
          updatedAt: FieldValue.serverTimestamp(),
        });
        await sendPushNotification(
          booking.customerId,
          'Payment failed',
          'Please try again',
          { type: 'payment_request', bookingId: order.parentRef.id },
        );
      }
    }
    return redirectResult(req, {
      ok: false,
      reason: body.error_Message ?? body.status ?? 'Payment not successful',
      txnid,
      kind: order.kind,
      parentId: order.parentRef.id,
    });
  }

  // SUCCESS path — same logic the verify-and-sync code uses.
  await applyPayUSuccess(order, { paymentId, signature: body.hash });

  return redirectResult(req, {
    ok: true,
    txnid,
    kind: order.kind,
    parentId: order.parentRef.id,
  });
}

// Some PayU integrations send a GET to surl/furl in addition to the POST
// (browser-history navigation). Handle it gracefully.
export async function GET(req: NextRequest): Promise<NextResponse> {
  return redirectResult(req, {
    ok: false,
    reason: 'PayU did not POST a result. Try again from the app.',
  });
}

function redirectResult(
  req: NextRequest,
  args: {
    ok: boolean;
    reason?: string;
    txnid?: string | null;
    kind?: string;
    parentId?: string;
  },
): NextResponse {
  // `req.url` can lose the public host in Next.js dev (it sometimes reports
  // 'localhost'). Build the redirect target from the actual Host header so
  // the in-app browser on the phone keeps using the LAN IP it came in on.
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') ?? 'http';
  const base =
    process.env.ADMIN_PUBLIC_URL ?? (host ? `${proto}://${host}` : req.url);
  const url = new URL('/payu/result', base);
  url.searchParams.set('ok', args.ok ? '1' : '0');
  if (args.reason) url.searchParams.set('reason', args.reason);
  if (args.txnid) url.searchParams.set('txnid', args.txnid);
  if (args.kind) url.searchParams.set('kind', args.kind);
  if (args.parentId) url.searchParams.set('id', args.parentId);
  console.log(`[payu-callback] redirecting to ${url.toString()}`);
  return NextResponse.redirect(url, 303);
}
