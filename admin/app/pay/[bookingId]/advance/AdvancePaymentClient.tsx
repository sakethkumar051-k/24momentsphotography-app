'use client';

import { useState, useEffect } from 'react';
import { formatCurrency, formatDate } from '@/lib/utils';
import {
  isTestOrderId,
  confirmTestOrder,
  isPayUOrderId,
  payuCheckoutPath,
} from '@/lib/test-gateway-client';
import { Shield, IndianRupee, Lock } from 'lucide-react';

// Razorpay types are declared globally in the sibling PaymentClient — avoid
// duplicating the `declare global` here so TS doesn't see merge conflicts.
interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

type WindowWithRazorpay = Window & {
  Razorpay: new (options: Record<string, unknown>) => { open: () => void };
};

interface Props {
  bookingId: string;
  customerName: string;
  serviceType: string;
  eventDate: string;
  pricePaise: number;
  percentage: number | null;
  razorpayOrderId: string;
}

export default function AdvancePaymentClient({
  bookingId,
  customerName,
  serviceType,
  eventDate,
  pricePaise,
  percentage,
  razorpayOrderId,
}: Props) {
  const [status, setStatus] = useState<
    'idle' | 'loading' | 'success' | 'failed'
  >('idle');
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

    if (isPayUOrderId(razorpayOrderId)) {
      window.location.href = payuCheckoutPath(razorpayOrderId);
      return;
    }

    if (isTestOrderId(razorpayOrderId)) {
      try {
        await confirmTestOrder(razorpayOrderId);
        setStatus('success');
        setTimeout(() => {
          const id = encodeURIComponent(bookingId);
          window.location.href = `team24moments://payment-success?bookingId=${id}&type=booking_advance`;
        }, 1500);
      } catch {
        setStatus('failed');
      }
      return;
    }

    if (!scriptLoaded) return;
    try {
      const options: Record<string, unknown> = {
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID!,
        amount: pricePaise,
        currency: 'INR',
        name: 'Team 24 Moments',
        description: `Advance · ${serviceType} Photography`,
        order_id: razorpayOrderId,
        prefill: { name: customerName },
        theme: { color: '#C9A84C' },
        handler: async (response: RazorpayResponse) => {
          try {
            const res = await fetch('/api/payments/verify-advance', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                bookingId,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpayOrderId: response.razorpay_order_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });
            if (!res.ok) {
              setStatus('failed');
              return;
            }
            setStatus('success');
            setTimeout(() => {
              const id = encodeURIComponent(bookingId);
              window.location.href = `team24moments://payment-success?bookingId=${id}&type=booking_advance`;
            }, 2000);
          } catch {
            setStatus('failed');
          }
        },
        modal: { ondismiss: () => setStatus('idle') },
      };

      const rzp = new (window as unknown as WindowWithRazorpay).Razorpay(
        options,
      );
      rzp.open();
    } catch {
      setStatus('failed');
    }
  }

  if (status === 'success') {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-6">
        <div className="glass-card p-8 text-center max-w-sm animate-fade-in">
          <div className="w-20 h-20 bg-success/20 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg
              className="w-10 h-10 text-success"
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
            Advance Confirmed
          </h1>
          <p className="text-gray-400 text-sm">
            Your dashboard is unlocking. Returning you to the app…
          </p>
          <p className="text-gold font-semibold text-xl mt-4">
            {formatCurrency(pricePaise)}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-navy flex flex-col">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-gold/5 rounded-full blur-3xl pointer-events-none" />

      <div className="flex-1 flex items-center justify-center p-6 relative z-10">
        <div className="w-full max-w-sm space-y-6 animate-fade-in">
          <div className="text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-gold to-gold-hover shadow-2xl shadow-gold/30 mb-3">
              <span className="text-2xl font-black text-navy">24</span>
            </div>
            <h1 className="text-lg font-bold tracking-wider text-white/90">
              TEAM <span className="text-gold">MOMENTS</span>
            </h1>
          </div>

          <div className="glass-card p-6 space-y-4">
            <h2 className="text-sm font-medium text-gray-400 uppercase tracking-wider flex items-center gap-2">
              <Lock className="w-3.5 h-3.5" />
              Advance to unlock dashboard
            </h2>

            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-sm text-gray-400">Customer</span>
                <span className="text-sm text-white font-medium">
                  {customerName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-gray-400">Service</span>
                <span className="text-sm text-white capitalize">
                  {serviceType?.replace('_', ' ')}
                </span>
              </div>
              {eventDate && (
                <div className="flex justify-between">
                  <span className="text-sm text-gray-400">Event Date</span>
                  <span className="text-sm text-white">
                    {formatDate(eventDate)}
                  </span>
                </div>
              )}
              <div className="border-t border-white/10 pt-3 flex justify-between items-baseline">
                <span className="text-sm text-gray-400">
                  Advance{percentage ? ` (${percentage}%)` : ''}
                </span>
                <span className="text-2xl font-bold text-gold">
                  {formatCurrency(pricePaise)}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={handlePay}
            disabled={!scriptLoaded || status === 'loading'}
            className="btn-gold w-full py-4 text-lg flex items-center justify-center gap-3 disabled:opacity-50"
          >
            {status === 'loading' ? (
              <span className="inline-flex items-center gap-2">
                <span className="w-5 h-5 border-2 border-navy/30 border-t-navy rounded-full animate-spin" />
                Processing…
              </span>
            ) : (
              <>
                <IndianRupee className="w-5 h-5" />
                Pay Advance
              </>
            )}
          </button>

          {status === 'failed' && (
            <div className="bg-error/10 border border-error/30 rounded-lg px-4 py-3 text-sm text-error text-center animate-fade-in">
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
