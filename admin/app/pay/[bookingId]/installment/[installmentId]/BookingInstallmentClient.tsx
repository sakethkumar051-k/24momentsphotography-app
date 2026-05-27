'use client';

import { useEffect, useState } from 'react';
import { formatCurrency } from '@/lib/utils';
import {
  isTestOrderId,
  confirmTestOrder,
  isPayUOrderId,
  payuCheckoutPath,
} from '@/lib/test-gateway-client';
import { Shield, IndianRupee } from 'lucide-react';

interface RazorpayLikeOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: { name?: string; contact?: string };
  theme?: { color: string };
  handler?: (response: unknown) => void;
  modal?: { ondismiss: () => void };
}

type RazorpayCtor = new (options: RazorpayLikeOptions) => { open: () => void };

interface Props {
  bookingId: string;
  installmentId: string;
  installmentNumber: number | null;
  customerName: string;
  customerPhone: string;
  serviceType: string;
  pricePaise: number;
  razorpayOrderId: string;
}

export default function BookingInstallmentClient(props: Props) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'success'>('idle');
  const [scriptLoaded, setScriptLoaded] = useState(false);

  useEffect(() => {
    if (document.querySelector('script[src*="razorpay"]')) {
      setScriptLoaded(true);
      return;
    }
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => setScriptLoaded(true);
    document.head.appendChild(s);
  }, []);

  async function pay() {
    setStatus('loading');

    if (isPayUOrderId(props.razorpayOrderId)) {
      window.location.href = payuCheckoutPath(props.razorpayOrderId);
      return;
    }

    if (isTestOrderId(props.razorpayOrderId)) {
      try {
        await confirmTestOrder(props.razorpayOrderId);
        setStatus('success');
        setTimeout(() => {
          const id = encodeURIComponent(props.bookingId);
          const inst = encodeURIComponent(props.installmentId);
          window.location.href = `team24moments://payment-success?bookingId=${id}&type=booking_installment&installmentId=${inst}`;
        }, 1500);
      } catch {
        setStatus('idle');
      }
      return;
    }

    if (!scriptLoaded) return;
    try {
      const options: RazorpayLikeOptions = {
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID!,
        amount: props.pricePaise,
        currency: 'INR',
        name: 'Team 24 Moments',
        description:
          props.installmentNumber != null
            ? `Installment ${props.installmentNumber} · ${props.serviceType}`
            : `Installment · ${props.serviceType}`,
        order_id: props.razorpayOrderId,
        prefill: {
          name: props.customerName,
          contact: props.customerPhone,
        },
        theme: { color: '#C9A84C' },
        // Razorpay's webhook finalises the payment and updates Firestore;
        // we just reflect success in the UI.
        handler: () => {
          setStatus('success');
          setTimeout(() => {
            const id = encodeURIComponent(props.bookingId);
            const inst = encodeURIComponent(props.installmentId);
            window.location.href = `team24moments://payment-success?bookingId=${id}&type=booking_installment&installmentId=${inst}`;
          }, 1500);
        },
        modal: { ondismiss: () => setStatus('idle') },
      };
      const Ctor = (window as unknown as { Razorpay: RazorpayCtor }).Razorpay;
      const rzp = new Ctor(options);
      rzp.open();
    } catch {
      setStatus('idle');
    }
  }

  if (status === 'success') {
    return (
      <div className="min-h-screen bg-[#080808] flex items-center justify-center p-6">
        <div className="rounded-2xl border border-[#222220] bg-[#111111] p-8 text-center max-w-sm">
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
          <p className="text-2xl font-bold text-white mb-2">Payment Submitted</p>
          <p className="text-gray-400 text-sm">
            Returning you to the app — confirmation will arrive shortly.
          </p>
          <p className="text-[#C9A84C] font-semibold mt-3">
            {formatCurrency(props.pricePaise)}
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
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-[#C9A84C] to-[#a8884c] shadow-2xl shadow-[#C9A84C]/30 mb-3">
              <span className="text-2xl font-black text-[#080808]">24</span>
            </div>
            <h1 className="text-lg font-bold tracking-wider text-white/90">
              TEAM <span className="text-[#C9A84C]">MOMENTS</span>
            </h1>
          </div>

          <div className="rounded-2xl border border-[#222220] bg-[#111111] p-6 space-y-4">
            <h2 className="text-sm font-medium text-gray-400 uppercase tracking-wider">
              {props.installmentNumber != null
                ? `Installment ${props.installmentNumber}`
                : 'Installment payment'}
            </h2>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-sm text-gray-400">Customer</span>
                <span className="text-sm text-white font-medium">
                  {props.customerName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-gray-400">Service</span>
                <span className="text-sm text-white capitalize">
                  {props.serviceType?.replace('_', ' ')}
                </span>
              </div>
              <div className="border-t border-white/10 pt-3 flex justify-between items-baseline">
                <span className="text-sm text-gray-400">Amount</span>
                <span className="text-2xl font-bold text-[#C9A84C]">
                  {formatCurrency(props.pricePaise)}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={pay}
            disabled={!scriptLoaded || status === 'loading'}
            className="btn-gold w-full py-4 text-lg flex items-center justify-center gap-3 disabled:opacity-50"
          >
            {status === 'loading' ? (
              <span className="inline-flex items-center gap-2">
                <span className="w-5 h-5 border-2 border-[#080808]/30 border-t-[#080808] rounded-full animate-spin" />
                Processing…
              </span>
            ) : (
              <>
                <IndianRupee className="w-5 h-5" />
                Pay Installment
              </>
            )}
          </button>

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
