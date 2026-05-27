import { adminDb } from '@/lib/firebase-admin';
import { formatCurrency } from '@/lib/utils';
import WeddingPaymentClient from '../../advance/WeddingPaymentClient';

interface Props {
  params: { weddingId: string; installmentId: string };
}

export default async function WeddingInstallmentPayPage({ params }: Props) {
  const { weddingId, installmentId } = params;

  const [weddingSnap, instSnap] = await Promise.all([
    adminDb.collection('weddings').doc(weddingId).get(),
    adminDb.collection('installments').doc(installmentId).get(),
  ]);

  if (!weddingSnap.exists || !instSnap.exists) {
    return <InfoPage title="Invalid Link" body="This payment link is invalid." />;
  }

  const wedding = weddingSnap.data()!;
  const inst = instSnap.data()!;

  if (inst.weddingId !== weddingId) {
    return <InfoPage title="Mismatched Link" body="This link doesn't belong to that wedding." />;
  }

  if (inst.status === 'paid') {
    return (
      <InfoPage
        title="Installment Paid"
        body="Thank you — this installment has already been paid."
        amount={inst.amount}
        success
      />
    );
  }

  if (inst.status !== 'requested' || !inst.razorpayOrderId) {
    return (
      <InfoPage
        title="Installment Not Ready"
        body="This installment isn't open for payment yet."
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
      amountPaise={inst.amount}
      razorpayOrderId={inst.razorpayOrderId}
      deepLinkType="wedding_installment"
      deepLinkExtra={{ installmentId }}
      headline={`Installment ${inst.installmentNumber}`}
      description={`Installment ${inst.installmentNumber} — ${wedding.brideName ?? ''} & ${wedding.groomName ?? ''}`}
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
