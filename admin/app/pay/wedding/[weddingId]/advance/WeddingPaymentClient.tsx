'use client';

import { useEffect, useState } from 'react';
import { formatCurrency, formatDate } from '@/lib/utils';
import { Shield, IndianRupee } from 'lucide-react';

interface RazorpayLikeOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: { name?: string; contact?: string; email?: string };
  theme?: { color: string };
  handler: () => void;
  modal?: { ondismiss: () => void };
}

type RazorpayCtor = new (options: RazorpayLikeOptions) => { open: () => void };

export interface WeddingPaymentClientProps {
  weddingId: string;
  brideName: string;
  groomName: string;
  customerName: string;
  customerPhone: string;
  weddingDate: string;
  totalPaise: number | null;
  amountPaise: number;
  razorpayOrderId: string;
  deepLinkType: 'wedding_advance' | 'wedding_installment';
  deepLinkExtra?: Record<string, string>;
  headline: string;
  description: string;
}

export default function WeddingPaymentClient(
  props: WeddingPaymentClientProps,
) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'failed'>(
    'idle',
  );
  const [scriptLoaded, setScriptLoaded] = useState(false);

  useEffect(() => {
    if (document.querySelector('script[src*="razorpay"]')) {
      setScriptLoaded(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => setScriptLoaded(true);
    document.head.appendChild(script);
  }, []);

  async function handlePay() {
    setStatus('loading');

    if (props.razorpayOrderId.startsWith('payu_')) {
      window.location.href = `/pay/payu/${encodeURIComponent(props.razorpayOrderId)}`;
      return;
    }

    if (props.razorpayOrderId.startsWith('order_test_')) {
      try {
        const res = await fetch('/api/test-gateway/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: props.razorpayOrderId }),
        });
        if (!res.ok) throw new Error(await res.text());
        setStatus('success');
        const extras = new URLSearchParams({
          type: props.deepLinkType,
          weddingId: props.weddingId,
          ...(props.deepLinkExtra ?? {}),
        }).toString();
        setTimeout(() => {
          window.location.href = `team24moments://payment-success?${extras}`;
        }, 1500);
      } catch {
        setStatus('failed');
      }
      return;
    }

    if (!scriptLoaded) return;
    try {
      const options: RazorpayLikeOptions = {
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID!,
        amount: props.amountPaise,
        currency: 'INR',
        name: 'Team 24 Moments',
        description: props.description,
        order_id: props.razorpayOrderId,
        prefill: {
          name: props.customerName,
          contact: props.customerPhone,
        },
        theme: { color: '#C9A84C' },
        handler: () => {
          // Razorpay's webhook finalises the payment; we just reflect success
          // locally and deep-link back into the mobile app.
          setStatus('success');
          const extras = new URLSearchParams({
            type: props.deepLinkType,
            weddingId: props.weddingId,
            ...(props.deepLinkExtra ?? {}),
          }).toString();
          setTimeout(() => {
            window.location.href = `team24moments://payment-success?${extras}`;
          }, 1500);
        },
        modal: { ondismiss: () => setStatus('idle') },
      };
      const Ctor = (window as unknown as { Razorpay: RazorpayCtor }).Razorpay;
      new Ctor(options).open();
    } catch {
      setStatus('failed');
    }
  }

  if (status === 'success') {
    return (
      <div className="min-h-screen bg-[#080808] flex items-center justify-center p-6">
        <div className="w-full max-w-sm text-center animate-fade-in rounded-2xl border border-[#222220] bg-[#111111] p-8">
          <div className="w-20 h-20 bg-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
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
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">
            Payment Successful!
          </h1>
          <p className="text-gray-400 text-sm">Redirecting you back to the app…</p>
          <p className="text-[#C9A84C] font-semibold text-xl mt-4">
            {formatCurrency(props.amountPaise)}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#080808] flex flex-col">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-[#C9A84C]/5 rounded-full blur-3xl pointer-events-none" />
      <div className="flex-1 flex items-center justify-center p-6 relative z-10">
        <div className="w-full max-w-sm space-y-6 animate-fade-in">
          <div className="text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-[#C9A84C] to-[#A88830] shadow-2xl shadow-[#C9A84C]/30 mb-3">
              <span className="text-2xl font-black text-[#080808]">24</span>
            </div>
            <h1 className="text-lg font-bold tracking-wider text-white/90">
              TEAM <span className="text-[#C9A84C]">MOMENTS</span>
            </h1>
          </div>

          <div className="rounded-2xl border border-[#222220] bg-[#111111] p-6 space-y-4">
            <h2 className="text-sm font-medium text-gray-400 uppercase tracking-wider">
              {props.headline}
            </h2>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-sm text-gray-400">Couple</span>
                <span className="text-sm text-white font-medium">
                  {props.brideName} & {props.groomName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-gray-400">Wedding date</span>
                <span className="text-sm text-white">
                  {props.weddingDate ? formatDate(props.weddingDate) : '—'}
                </span>
              </div>
              {props.totalPaise != null && (
                <div className="flex justify-between">
                  <span className="text-sm text-gray-400">Quoted total</span>
                  <span className="text-sm text-gray-300">
                    {formatCurrency(props.totalPaise)}
                  </span>
                </div>
              )}
              <div className="border-t border-[#222220] pt-3 flex justify-between items-baseline">
                <span className="text-sm text-gray-400">Amount due</span>
                <span className="text-2xl font-bold text-[#C9A84C]">
                  {formatCurrency(props.amountPaise)}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={handlePay}
            disabled={!scriptLoaded || status === 'loading'}
            className="w-full py-4 rounded-xl font-semibold bg-gradient-to-r from-[#C9A84C] to-[#A88830] text-[#080808] flex items-center justify-center gap-3 disabled:opacity-50"
          >
            {status === 'loading' ? (
              <span className="inline-flex items-center gap-2">
                <span className="w-5 h-5 border-2 border-[#080808]/30 border-t-[#080808] rounded-full animate-spin" />
                Processing…
              </span>
            ) : (
              <>
                <IndianRupee className="w-5 h-5" />
                Pay Now
              </>
            )}
          </button>

          {status === 'failed' && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400 text-center">
              Payment failed. Please try again.
            </div>
          )}

          <div className="flex items-center justify-center gap-4 text-xs text-gray-500">
            <span className="flex items-center gap-1">
              <Shield className="w-3 h-3" />
              Secure Payment
            </span>
            <span>•</span>
            <span>Powered by Razorpay</span>
          </div>
        </div>
      </div>
    </div>
  );
}
