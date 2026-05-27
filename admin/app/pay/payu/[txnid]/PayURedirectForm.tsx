'use client';

import { useEffect, useRef, useState } from 'react';
import type { PayURequestParams } from '@/lib/payu';

/**
 * Submits a form to PayU's hosted checkout. iOS Safari often silently
 * blocks programmatic cross-origin form posts without a user gesture, so
 * the visible "Continue to PayU" button is the primary path; we also
 * try once on mount as a best-effort fast path.
 */
export default function PayURedirectForm({ payu }: { payu: PayURequestParams }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [autoTried, setAutoTried] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        formRef.current?.submit();
      } catch {
        /* ignore — user will tap the button */
      }
      setAutoTried(true);
    }, 100);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="min-h-screen bg-[#080808] flex items-center justify-center p-6">
      <div className="rounded-2xl border border-[#222220] bg-[#111111] p-8 text-center max-w-sm w-full">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-[#C9A84C] to-[#a8884c] mb-5">
          <span className="text-2xl font-black text-[#080808]">24</span>
        </div>
        <p className="text-2xl font-bold text-white mb-1">₹{payu.amount}</p>
        <p className="text-sm text-gray-400 mb-6">{payu.productinfo}</p>

        <button
          type="button"
          onClick={() => formRef.current?.submit()}
          className="w-full py-4 rounded-xl bg-[#C9A84C] text-black text-lg font-semibold hover:opacity-90 active:opacity-80 transition"
        >
          Continue to PayU →
        </button>

        <p className="text-[11px] text-gray-500 mt-4">
          {autoTried
            ? "Tap the button to open PayU's secure page."
            : 'Loading PayU…'}
        </p>

        <p className="text-[10px] text-gray-600 mt-3 font-mono break-all">
          {payu.txnid}
        </p>
      </div>

      <form
        ref={formRef}
        method="POST"
        action={payu.action}
        target="_self"
        style={{ display: 'none' }}
      >
        <input type="hidden" name="key" value={payu.key} />
        <input type="hidden" name="txnid" value={payu.txnid} />
        <input type="hidden" name="amount" value={payu.amount} />
        <input type="hidden" name="productinfo" value={payu.productinfo} />
        <input type="hidden" name="firstname" value={payu.firstname} />
        <input type="hidden" name="email" value={payu.email} />
        <input type="hidden" name="phone" value={payu.phone} />
        <input type="hidden" name="surl" value={payu.surl} />
        <input type="hidden" name="furl" value={payu.furl} />
        <input type="hidden" name="hash" value={payu.hash} />
        <input type="hidden" name="udf1" value={payu.udf1} />
        <input type="hidden" name="udf2" value={payu.udf2} />
        <input type="hidden" name="udf3" value={payu.udf3} />
        <input type="hidden" name="udf4" value={payu.udf4} />
        <input type="hidden" name="udf5" value={payu.udf5} />
        <input
          type="hidden"
          name="service_provider"
          value={payu.service_provider}
        />
      </form>
    </div>
  );
}
