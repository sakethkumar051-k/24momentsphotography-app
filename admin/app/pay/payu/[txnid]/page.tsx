import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { resolvePayUOrder } from '@/lib/payu-resolver';
import { buildPayURequest, isPayUEnabled } from '@/lib/payu';
import { verifyPayUTransaction } from '@/lib/payu-verify';
import { applyPayUSuccess } from '@/lib/payu-apply';
import PayURedirectForm from './PayURedirectForm';

interface Props {
  params: { txnid: string };
}

/**
 * Hosted PayU checkout page. Looks up the txnid in Firestore, recomputes the
 * PayU request hash with the resolved customer/amount details, and renders
 * a form that auto-submits to PayU's hosted checkout. PayU 302s back to
 * /api/payu/callback with the result.
 */
export default async function PayUCheckoutPage({ params }: Props) {
  const t0 = Date.now();
  const { txnid } = params;
  console.log(`[payu-page] start ${txnid}`);

  if (!isPayUEnabled()) {
    return (
      <Info
        title="PayU is not configured"
        body="Set PAYU_KEY and PAYU_SALT in admin/.env.local and restart the admin dev server."
      />
    );
  }

  let order: Awaited<ReturnType<typeof resolvePayUOrder>>;
  try {
    order = await resolvePayUOrder(txnid);
  } catch (err) {
    console.error('[payu-page] resolve failed', err);
    return (
      <Info
        title="Lookup failed"
        body={
          err instanceof Error ? err.message : 'Could not look up the order.'
        }
      />
    );
  }
  if (!order) {
    console.warn(`[payu-page] no entity for ${txnid}`);
    return (
      <Info
        title="Order not found"
        body={`No matching booking, wedding or installment for ${txnid}. Click "Request Advance" again from the admin to mint a fresh PayU order.`}
      />
    );
  }
  console.log(`[payu-page] resolved ${order.kind} in ${Date.now() - t0}ms`);

  // Idempotency: if Firestore already shows paid, redirect to the result
  // page (which deep-links back to the mobile app).
  const refSnap = await order.ref.get();
  const refData = refSnap.data() ?? {};
  let alreadyPaid = false;
  if (order.kind === 'booking_balance' && refData.status === 'paid') {
    alreadyPaid = true;
  } else if (
    (order.kind === 'booking_advance' || order.kind === 'wedding_advance') &&
    refData.advance?.status === 'paid'
  ) {
    alreadyPaid = true;
  } else if (
    (order.kind === 'booking_installment' ||
      order.kind === 'wedding_installment') &&
    refData.status === 'paid'
  ) {
    alreadyPaid = true;
  }
  if (alreadyPaid) {
    redirect(
      `/payu/result?ok=1&txnid=${encodeURIComponent(txnid)}&kind=${encodeURIComponent(
        order.kind,
      )}&id=${encodeURIComponent(order.parentRef.id)}`,
    );
  }

  // Safety net: ask PayU server-to-server whether this txnid was already
  // settled. If yes (the browser callback was missed — common on iOS SVC
  // dismissed mid-redirect), apply the same Firestore mutations now and
  // redirect to the result page. Avoids "Pay Now still showing after a
  // successful payment" and avoids PayU rejecting a duplicate-txnid resubmit.
  try {
    const verified = await verifyPayUTransaction(txnid);
    console.log(`[payu-page] verify status=${verified.status} for ${txnid}`);
    if (verified.status === 'success') {
      await applyPayUSuccess(order, {
        paymentId: verified.paymentId ?? `payu_${txnid}`,
        signature: 'verified',
      });
      redirect(
        `/payu/result?ok=1&txnid=${encodeURIComponent(txnid)}&kind=${encodeURIComponent(
          order.kind,
        )}&id=${encodeURIComponent(order.parentRef.id)}`,
      );
    }
    if (verified.status === 'failure') {
      redirect(
        `/payu/result?ok=0&txnid=${encodeURIComponent(txnid)}&reason=${encodeURIComponent(
          'PayU reported failure',
        )}&kind=${encodeURIComponent(
          order.kind,
        )}&id=${encodeURIComponent(order.parentRef.id)}`,
      );
    }
    // 'not_found' | 'pending' | 'unknown' → fall through and show form.
  } catch (err) {
    // Non-fatal — verify is a safety net, not a hard requirement.
    console.warn('[payu-page] verify failed (non-fatal)', err);
  }

  // Resolve the host the browser should be redirected back to. Prefer
  // ADMIN_PUBLIC_URL (e.g. ngrok or production URL); fall back to the
  // request's own host.
  const hdrs = headers();
  const host = hdrs.get('x-forwarded-host') ?? hdrs.get('host');
  const proto = hdrs.get('x-forwarded-proto') ?? 'http';
  const fallbackOrigin = host ? `${proto}://${host}` : '';
  const callbackOrigin = process.env.ADMIN_PUBLIC_URL ?? fallbackOrigin;

  const payu = buildPayURequest({
    txnid,
    amountPaise: order.amountPaise,
    productinfo: order.productinfo,
    firstname: order.customerName.split(' ')[0] || 'Customer',
    email: order.customerEmail,
    phone: order.customerPhone,
    callbackOrigin,
    udf1: order.kind,
  });

  return <PayURedirectForm payu={payu} />;
}

function Info({
  title,
  body,
  amount,
  success,
}: {
  title: string;
  body: string;
  amount?: number | null;
  success?: boolean;
}) {
  return (
    <div className="min-h-screen bg-[#080808] flex items-center justify-center p-6">
      <div className="rounded-2xl border border-[#222220] bg-[#111111] p-8 text-center max-w-sm">
        {success && (
          <div className="w-16 h-16 bg-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg
              className="w-8 h-8 text-emerald-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M5 13l4 4L19 7"
              />
            </svg>
          </div>
        )}
        <p className="text-2xl font-bold text-white mb-2">{title}</p>
        <p className="text-gray-400 text-sm">{body}</p>
        {amount != null && (
          <p className="text-[#C9A84C] font-semibold mt-3">
            ₹{(amount / 100).toLocaleString('en-IN')}
          </p>
        )}
      </div>
    </div>
  );
}
