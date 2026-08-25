import { adminDb } from '@/lib/firebase-admin';
import { formatCurrency } from '@/lib/utils';
import { fetchRazorpayOrderAmount } from '@/lib/razorpay-order';
import PaymentClient from './PaymentClient';

interface Props {
  params: { bookingId: string };
}

export default async function PayPage({ params }: Props) {
  const { bookingId } = params;

  const bookingSnap = await adminDb.collection('bookings').doc(bookingId).get();

  if (!bookingSnap.exists) {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-6">
        <div className="glass-card p-8 text-center max-w-sm">
          <p className="text-2xl font-bold text-white mb-2">Booking Not Found</p>
          <p className="text-gray-400 text-sm">
            This payment link is invalid or has expired.
          </p>
        </div>
      </div>
    );
  }

  const booking = bookingSnap.data()!;

  if (booking.paymentStatus === 'paid') {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-6">
        <div className="glass-card p-8 text-center max-w-sm">
          <div className="w-16 h-16 bg-success/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <p className="text-2xl font-bold text-white mb-2">Already Paid</p>
          <p className="text-gray-400 text-sm">
            This booking has already been paid for.
          </p>
          <p className="text-gold font-semibold mt-3">
            {formatCurrency(booking.price || 0)}
          </p>
        </div>
      </div>
    );
  }

  if (!booking.price) {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-6">
        <div className="glass-card p-8 text-center max-w-sm">
          <p className="text-2xl font-bold text-white mb-2">Price Not Set</p>
          <p className="text-gray-400 text-sm">
            The studio hasn&apos;t set a price for this booking yet.
          </p>
        </div>
      </div>
    );
  }

  // Only a live payment request is payable ('failed' stays payable so the
  // customer can retry the same checkout). Rendering checkout outside a
  // request would let this page charge an unconfirmed amount (or re-charge
  // after a cancelled request).
  if (
    (booking.paymentStatus !== 'requested' &&
      booking.paymentStatus !== 'failed') ||
    !booking.paymentOrderId
  ) {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-6">
        <div className="glass-card p-8 text-center max-w-sm">
          <p className="text-2xl font-bold text-white mb-2">Not Ready Yet</p>
          <p className="text-gray-400 text-sm">
            The studio hasn&apos;t requested a balance payment for this booking
            yet. You&apos;ll be notified when it&apos;s time to pay.
          </p>
        </div>
      </div>
    );
  }

  // Charge the outstanding balance (total minus any advance paid) — never
  // the full contract price. The gateway's own order amount wins when we can
  // read it: checkout charges the ORDER, so displaying anything else would
  // misstate the charge. The computed balance is the test-mode fallback.
  const advancePaid =
    booking.advance?.status === 'paid' ? (booking.advance.paidAmount ?? 0) : 0;
  const computedDue = Math.max(0, booking.price - advancePaid);
  if (computedDue <= 0) {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-6">
        <div className="glass-card p-8 text-center max-w-sm">
          <p className="text-2xl font-bold text-white mb-2">All Set</p>
          <p className="text-gray-400 text-sm">
            No balance remaining on this booking.
          </p>
        </div>
      </div>
    );
  }
  const orderAmount = await fetchRazorpayOrderAmount(booking.paymentOrderId);
  const amountDue = orderAmount ?? computedDue;

  return (
    <PaymentClient
      bookingId={bookingId}
      customerName={booking.customerName}
      serviceType={booking.serviceType}
      eventDate={booking.eventDate?.toDate?.()?.toISOString() || ''}
      pricePaise={amountDue}
      razorpayOrderId={booking.paymentOrderId}
    />
  );
}
