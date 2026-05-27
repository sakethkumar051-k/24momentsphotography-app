import { adminDb } from '@/lib/firebase-admin';
import { formatCurrency } from '@/lib/utils';
import BookingInstallmentClient from './BookingInstallmentClient';

interface Props {
  params: { bookingId: string; installmentId: string };
}

export default async function BookingInstallmentPayPage({ params }: Props) {
  const { bookingId, installmentId } = params;

  const [bookingSnap, instSnap] = await Promise.all([
    adminDb.collection('bookings').doc(bookingId).get(),
    adminDb.collection('installments').doc(installmentId).get(),
  ]);

  if (!bookingSnap.exists || !instSnap.exists) {
    return <Info title="Invalid Link" body="This payment link is invalid." />;
  }

  const booking = bookingSnap.data()!;
  const inst = instSnap.data()!;

  if (inst.bookingId !== bookingId) {
    return (
      <Info
        title="Mismatched Link"
        body="This installment doesn't belong to that booking."
      />
    );
  }

  if (inst.status === 'paid') {
    return (
      <Info
        title="Installment Paid"
        body="Thanks — this installment has already been paid."
        amount={inst.amount}
        success
      />
    );
  }

  if (inst.status !== 'requested' || !inst.razorpayOrderId) {
    return (
      <Info
        title="Installment Not Ready"
        body="This installment isn't open for payment yet."
      />
    );
  }

  return (
    <BookingInstallmentClient
      bookingId={bookingId}
      installmentId={installmentId}
      installmentNumber={inst.installmentNumber ?? null}
      customerName={booking.customerName ?? ''}
      customerPhone={booking.customerPhone ?? ''}
      serviceType={booking.serviceType ?? ''}
      pricePaise={inst.amount}
      razorpayOrderId={inst.razorpayOrderId}
    />
  );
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
            {formatCurrency(amount)}
          </p>
        )}
      </div>
    </div>
  );
}
