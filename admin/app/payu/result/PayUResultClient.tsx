'use client';

interface Props {
  ok: boolean;
  reason?: string;
  txnid?: string;
  kind?: string;
  parentId?: string;
}

/**
 * Final landing page after PayU. We deliberately do NOT auto-redirect to a
 * `team24moments://` deep link — Safari View Controller flashes "Safari
 * can't find server" for unknown schemes before iOS hands off, which
 * confuses users. The mobile app's Firestore listener picks up the new
 * state immediately, so the user can just close this view manually OR tap
 * "Return to app" which fires the deep link as a user gesture (always
 * works).
 */
export default function PayUResultClient({
  ok,
  reason,
  txnid,
  kind,
  parentId,
}: Props) {
  return (
    <div className="min-h-screen bg-[#080808] flex items-center justify-center p-6">
      <div className="rounded-2xl border border-[#222220] bg-[#111111] p-8 text-center max-w-sm">
        <div
          className={`w-20 h-20 mx-auto mb-6 rounded-full flex items-center justify-center ${
            ok ? 'bg-emerald-500/20' : 'bg-red-500/20'
          }`}
        >
          {ok ? (
            <svg
              className="w-10 h-10 text-emerald-400"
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
          ) : (
            <svg
              className="w-10 h-10 text-red-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          )}
        </div>
        <p className="text-2xl font-bold text-white mb-2">
          {ok ? 'Payment successful' : 'Payment failed'}
        </p>
        <p className="text-gray-400 text-sm">
          {ok
            ? 'Your booking has been updated.'
            : (reason ?? 'Please try again from the app.')}
        </p>

        {ok && (
          <div className="mt-6 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-left">
            <p className="text-xs text-emerald-300 font-semibold uppercase tracking-wider mb-1">
              Next step
            </p>
            <p className="text-sm text-emerald-100">
              Tap{' '}
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/30 text-emerald-50 font-medium">
                Done
              </span>{' '}
              at the top-left to close this view and return to the app.
              Your status is already updated.
            </p>
          </div>
        )}

        {txnid && (
          <p className="text-[11px] text-gray-600 mt-4 font-mono break-all">
            txn: {txnid}
          </p>
        )}
        <button
          onClick={() => {
            const link = buildDeepLink({ kind, parentId, ok });
            if (link) window.location.href = link;
          }}
          className="mt-6 px-4 py-2 rounded-lg border border-[#C9A84C]/40 text-[#C9A84C] text-xs"
        >
          Try opening app directly
        </button>
      </div>
    </div>
  );
}

function buildDeepLink({
  kind,
  parentId,
  ok,
}: {
  kind?: string;
  parentId?: string;
  ok: boolean;
}): string | null {
  if (!ok) return null;
  const params = new URLSearchParams();
  if (kind === 'wedding_advance' && parentId) {
    params.set('type', 'wedding_advance');
    params.set('weddingId', parentId);
  } else if (kind === 'wedding_installment' && parentId) {
    params.set('type', 'wedding_installment');
    params.set('weddingId', parentId);
  } else if (kind === 'booking_advance' && parentId) {
    params.set('type', 'booking_advance');
    params.set('bookingId', parentId);
  } else if (kind === 'booking_installment' && parentId) {
    params.set('type', 'booking_installment');
    params.set('bookingId', parentId);
  } else if (kind === 'booking_balance' && parentId) {
    params.set('bookingId', parentId);
  } else {
    return null;
  }
  return `team24moments://payment-success?${params.toString()}`;
}
