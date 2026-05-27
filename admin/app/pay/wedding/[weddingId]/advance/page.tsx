import { adminDb } from '@/lib/firebase-admin';
import { formatCurrency } from '@/lib/utils';
import WeddingPaymentClient from './WeddingPaymentClient';

interface Props {
  params: { weddingId: string };
}

export default async function WeddingAdvancePayPage({ params }: Props) {
  const { weddingId } = params;

  const weddingSnap = await adminDb
    .collection('weddings')
    .doc(weddingId)
    .get();

  if (!weddingSnap.exists) {
    return (
      <InfoPage
        title="Wedding Not Found"
        body="This payment link is invalid or has expired."
      />
    );
  }

  const wedding = weddingSnap.data()!;

  if (wedding.advance?.status === 'paid') {
    return (
      <InfoPage
        title="Advance Already Paid"
        body="Your advance has already been received. Head back to the app to see your dashboard."
        amount={wedding.advance?.paidAmount}
        success
      />
    );
  }

  if (
    wedding.advance?.status !== 'requested' ||
    !wedding.advance?.amount ||
    !wedding.advance?.razorpayOrderId
  ) {
    return (
      <InfoPage
        title="Advance Not Ready"
        body="The studio hasn't set up the advance for this wedding yet. Please try again shortly."
      />
    );
  }

  return (
    <WeddingPaymentClient
      weddingId={weddingId}
      brideName={wedding.brideName ?? ''}
      groomName={wedding.groomName ?? ''}
      customerName={wedding.customerName ?? ''}
      customerPhone={wedding.customerPhone ?? ''}
      weddingDate={wedding.weddingDate?.toDate?.()?.toISOString?.() ?? ''}
      totalPaise={wedding.quotation?.totalAmount ?? null}
      amountPaise={wedding.advance.amount}
      razorpayOrderId={wedding.advance.razorpayOrderId}
      deepLinkType="wedding_advance"
      headline="Wedding Advance Payment"
      description={`Wedding advance — ${wedding.brideName ?? ''} & ${wedding.groomName ?? ''}`}
    />
  );
}

function InfoPage({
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
            {formatCurrency(amount)}
          </p>
        )}
      </div>
    </div>
  );
}
