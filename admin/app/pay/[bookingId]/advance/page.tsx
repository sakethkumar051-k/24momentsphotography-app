import { adminDb } from '@/lib/firebase-admin';
import { formatCurrency } from '@/lib/utils';
import AdvancePaymentClient from './AdvancePaymentClient';

interface Props {
  params: { bookingId: string };
}

export default async function PayAdvancePage({ params }: Props) {
  const { bookingId } = params;
  const bookingSnap = await adminDb.collection('bookings').doc(bookingId).get();

  if (!bookingSnap.exists) {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-6">
        <div className="glass-card p-8 text-center max-w-sm">
          <p className="text-2xl font-bold text-white mb-2">
            Booking Not Found
          </p>
          <p className="text-gray-400 text-sm">
            This payment link is invalid or has expired.
          </p>
        </div>
      </div>
    );
  }

  const booking = bookingSnap.data()!;
  const advance = booking.advance ?? null;

  if (advance?.status === 'paid') {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-6">
        <div className="glass-card p-8 text-center max-w-sm">
          <div className="w-16 h-16 bg-success/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg
              className="w-8 h-8 text-success"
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
          <p className="text-2xl font-bold text-white mb-2">Advance Paid</p>
          <p className="text-gray-400 text-sm">
            Your booking dashboard is unlocked. Return to the app to continue.
          </p>
          <p className="text-gold font-semibold mt-3">
            {formatCurrency(advance.paidAmount ?? advance.amount ?? 0)}
          </p>
        </div>
      </div>
    );
  }

  if (
    !advance ||
    advance.status !== 'requested' ||
    !advance.amount ||
    !advance.razorpayOrderId
  ) {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-6">
        <div className="glass-card p-8 text-center max-w-sm">
          <p className="text-2xl font-bold text-white mb-2">Not Ready</p>
          <p className="text-gray-400 text-sm">
            The studio hasn&apos;t requested an advance yet — please try again
            shortly.
          </p>
        </div>
      </div>
    );
  }

  return (
    <AdvancePaymentClient
      bookingId={bookingId}
      customerName={booking.customerName ?? ''}
      serviceType={booking.serviceType ?? ''}
      eventDate={booking.eventDate?.toDate?.()?.toISOString() ?? ''}
      pricePaise={advance.amount}
      percentage={advance.percentage ?? null}
      razorpayOrderId={advance.razorpayOrderId}
    />
  );
}
