import type {
  AdvanceStatus,
  BookingDocument,
  BookingQuotation,
  InstallmentDocument,
  ProgressStage,
  WeddingDocument,
} from '../types';

export type NextStepTone = 'gold' | 'calm' | 'success' | 'danger';

export type NextStepAction =
  | 'accept_quote'
  | 'pay_studio_cash'
  | 'rate'
  | 'view_photos'
  | null;

export interface BookingNextStep {
  /** Stable key so the screen can branch without re-deriving state. */
  key: string;
  eyebrow?: string;
  title: string;
  body?: string;
  action: NextStepAction;
  /** Paise amount for pay actions, when known. */
  amountPaise?: number | null;
  installmentId?: string;
  installmentNumber?: number;
  tone: NextStepTone;
}

const SHOOT_STAGE_COPY: Partial<Record<ProgressStage, { title: string; body: string }>> = {
  preparing: {
    title: "We're getting ready",
    body: 'Your crew and equipment are being finalised. Everything is in hand.',
  },
  crew_dispatched: {
    title: 'Your crew is on the way',
    body: 'Our team has left for your venue with everything needed.',
  },
  on_site: {
    title: 'Your crew has arrived',
    body: 'The team is at your venue and setting up.',
  },
  shoot_in_progress: {
    title: 'Your shoot is live',
    body: "Cameras are rolling. Relax and enjoy — we're capturing every moment.",
  },
  shoot_complete: {
    title: 'Shoot complete',
    body: 'All done at the venue. Your memories are safe with us.',
  },
  data_first_copy: {
    title: 'Safeguarding your photos',
    body: 'A first backup copy of all data has been completed.',
  },
  data_copied: {
    title: 'Data secured',
    body: 'Every photo and video has been backed up safely.',
  },
  sent_to_editing: {
    title: 'Off to editing',
    body: 'Your photos are with our editors for careful finishing.',
  },
  editing: {
    title: 'Editing in progress',
    body: 'Our editors are polishing each photo. This takes a little time — it is worth it.',
  },
  review_ready: {
    title: 'Almost there',
    body: 'Final review is under way before we deliver everything to you.',
  },
};

function firstRequestedInstallment(
  installments: InstallmentDocument[],
): InstallmentDocument | undefined {
  return installments.find((i) => i.status === 'requested');
}

/** Only an explicitly accepted zero-total quote is free; missing prices are unknown. */
export function bookingHasNoCharge(booking: BookingDocument): boolean {
  return booking.quotation?.status === 'accepted' && booking.quotation.totalAmount === 0;
}

export function bookingDashboardUnlocked(booking: BookingDocument): boolean {
  return !booking.quotation || booking.advance?.status === 'paid' ||
    booking.paymentStatus === 'paid' || bookingHasNoCharge(booking);
}

/**
 * Single source of truth for "the one thing the customer should do next"
 * on a booking. Pure — no Firestore, no React.
 */
export function bookingNextStep(
  booking: BookingDocument,
  opts: { installments: InstallmentDocument[]; hasRated: boolean; photosCount: number },
): BookingNextStep {
  // A cancelled or declined booking must never ask for money, whatever the
  // quotation and advance fields still say.
  if (booking.status === 'cancelled') {
    return {
      key: 'cancelled',
      eyebrow: 'CANCELLED',
      title: 'This booking is cancelled',
      body: 'Nothing more to pay. Call us if you would like to book again.',
      action: null,
      tone: 'calm',
    };
  }
  if (booking.status === 'declined') {
    return {
      key: 'declined',
      eyebrow: 'NOT AVAILABLE',
      title: 'We could not take this booking',
      body: 'Please call us and we will help you find another date.',
      action: null,
      tone: 'calm',
    };
  }

  const quotation: BookingQuotation | undefined = booking.quotation;
  const usesV2 = !!quotation;
  const qStatus = quotation?.status;
  const advanceStatus: AdvanceStatus = booking.advance?.status ?? 'not_requested';
  const paymentCleared = booking.paymentStatus === 'paid' || bookingHasNoCharge(booking);
  const unlocked = bookingDashboardUnlocked(booking);

  // ── V2 flow: quotation → advance → lifecycle ─────────────────
  if (usesV2 && !unlocked && qStatus !== 'accepted') {
    if (qStatus === 'sent') {
      return {
        key: 'quote_sent',
        eyebrow: 'STEP 1 · QUOTATION',
        title: 'Your quotation is ready',
        body: 'Review the price details below, then accept to continue your booking.',
        action: 'accept_quote',
        tone: 'gold',
      };
    }
    if (qStatus === 'rejected') {
      return {
        key: 'quote_rejected',
        eyebrow: 'QUOTATION',
        title: 'Revised price coming soon',
        body: 'The studio is preparing a revised quotation for you. No payment is due right now.',
        action: null,
        tone: 'calm',
      };
    }
    // draft or missing status
    return {
      key: 'quote_draft',
      eyebrow: 'STEP 1 · QUOTATION',
      title: 'Preparing your quotation',
      body: 'Our studio is putting together your price details. We will notify you as soon as it is ready.',
      action: null,
      tone: 'calm',
    };
  }

  if (usesV2 && !unlocked && qStatus === 'accepted') {
    if (advanceStatus === 'requested') {
      return {
        key: 'advance_requested',
        eyebrow: 'STEP 2 · ADVANCE',
        title: 'Pay your advance to the studio',
        body: "Pay this amount to the studio directly by UPI or cash to confirm your shoot date. We'll mark it here once received.",
        action: 'pay_studio_cash',
        amountPaise: booking.advance?.amount ?? null,
        tone: 'gold',
      };
    }
    return {
      key: 'advance_waiting',
      eyebrow: 'STEP 2 · ADVANCE',
      title: 'Advance amount coming',
      body: 'You accepted the quotation. The studio will tell you the advance amount next.',
      action: null,
      tone: 'calm',
    };
  }

  if (paymentCleared) {
    // Fall through to lifecycle — the studio has recorded the payment.
  } else if (!usesV2) {
    // ── Legacy flow (no quotation): direct balance payment ───────
    if (booking.paymentStatus === 'requested' || booking.paymentStatus === 'unpaid') {
      if (booking.price && booking.price > 0 && booking.status !== 'pending') {
        return {
          key: 'balance_cash_due',
          eyebrow: 'PAYMENT',
          title: 'Payment due to the studio',
          body: "Pay the studio directly by UPI or cash — we'll mark it here once received.",
          action: 'pay_studio_cash',
          amountPaise: booking.price ?? null,
          tone: 'gold',
        };
      }
    }
  }

  // ── Unlocked lifecycle ───────────────────────────────────────
  const pendingInst =
    paymentCleared
      ? undefined
      : firstRequestedInstallment(opts.installments ?? []);
  if (pendingInst) {
    const total = booking.totalInstallments ?? (opts.installments?.length || 0);
    return {
      key: 'installment_due',
      eyebrow: 'PAYMENT',
      title:
        total > 1
          ? `Installment ${pendingInst.installmentNumber ?? ''} of ${total} is due`
          : 'An installment is due',
      body: "Pay the studio directly by UPI or cash — we'll mark it here once received.",
      action: 'pay_studio_cash',
      amountPaise: pendingInst.amount ?? null,
      installmentId: pendingInst.id,
      installmentNumber: pendingInst.installmentNumber,
      tone: 'gold',
    };
  }

  if (!usesV2 && booking.paymentStatus === 'unpaid' && booking.status !== 'pending') {
    return {
      key: 'balance_unpaid_legacy',
      eyebrow: 'PAYMENT',
      title: 'Awaiting amount from the studio',
      body: "The studio will tell you the amount. We'll mark it here once received.",
      action: null,
      tone: 'calm',
    };
  }

  if (booking.deliveryStatus === 'released') {
    if (!opts.hasRated) {
      return {
        key: 'photos_ready_rate',
        eyebrow: 'DELIVERED',
        title: 'Your photos are ready',
        body: 'Relive your moments below — then tell us how we did. It means a lot to our team.',
        action: 'rate',
        tone: 'success',
      };
    }
    return {
      key: 'all_done',
      eyebrow: 'COMPLETE',
      title: 'Everything is delivered',
      body: 'Thank you for choosing 24 Moments. We would love to capture your next occasion too.',
      action: null,
      tone: 'success',
    };
  }

  const stage = booking.progress?.stage;
  if (stage && SHOOT_STAGE_COPY[stage]) {
    const copy = SHOOT_STAGE_COPY[stage]!;
    return { key: `progress_${stage}`, title: copy.title, body: copy.body, action: null, tone: 'calm' };
  }

  return {
    key: 'studio_working',
    eyebrow: 'IN PROGRESS',
    title: 'Your booking is confirmed',
    body: 'Our team is taking care of everything. You will hear from us at every step.',
    action: null,
    tone: 'calm',
  };
}

/**
 * Wedding counterpart of {@link bookingNextStep}. Same contract so the home
 * screen can rank booking and wedding steps against each other and show the
 * customer exactly one instruction.
 */
export function weddingNextStep(
  wedding: WeddingDocument,
  opts: { installments: InstallmentDocument[] },
): BookingNextStep {
  if (wedding.status === 'cancelled') {
    return {
      key: 'w_cancelled',
      eyebrow: 'CANCELLED',
      title: 'This booking is cancelled',
      body: 'Nothing more to pay. Call us if you would like to book again.',
      action: null,
      tone: 'calm',
    };
  }

  const qStatus = wedding.quotation?.status;
  const advanceStatus: AdvanceStatus = wedding.advance?.status ?? 'not_requested';

  if (advanceStatus !== 'paid') {
    if (qStatus === 'sent' || qStatus === 'revised') {
      return {
        key: 'w_quote_sent',
        eyebrow: 'STEP 1 · PRICE',
        title: 'Your price is ready',
        body: 'Look at the price below. If it is fine, tap Accept to go ahead.',
        action: 'accept_quote',
        tone: 'gold',
      };
    }
    if (qStatus === 'accepted') {
      if (advanceStatus === 'requested') {
        return {
          key: 'w_advance_requested',
          eyebrow: 'STEP 2 · BOOKING AMOUNT',
          title: 'Pay the booking amount to the studio',
          body: 'Pay the studio directly by UPI or cash. Once we mark it received, your dates are locked and you can see every event.',
          action: 'pay_studio_cash',
          amountPaise: wedding.advance?.amount ?? null,
          tone: 'gold',
        };
      }
      return {
        key: 'w_advance_waiting',
        eyebrow: 'STEP 2 · BOOKING AMOUNT',
        title: 'We are preparing your booking amount',
        body: 'You accepted the price. We will tell you the booking amount shortly.',
        action: null,
        tone: 'calm',
      };
    }
    if (qStatus === 'rejected') {
      return {
        key: 'w_quote_rejected',
        eyebrow: 'PRICE',
        title: 'We are making a new price for you',
        body: 'Nothing to pay right now. We will send a new price soon.',
        action: null,
        tone: 'calm',
      };
    }
    return {
      key: 'w_quote_draft',
      eyebrow: 'STEP 1 · PRICE',
      title: 'We are preparing your price',
      body: 'We received your details. Your price will reach you within a day.',
      action: null,
      tone: 'calm',
    };
  }

  const pendingInst = firstRequestedInstallment(opts.installments ?? []);
  if (pendingInst) {
    const total = wedding.totalInstallments ?? (opts.installments?.length || 0);
    return {
      key: 'w_installment_due',
      eyebrow: 'PAYMENT',
      title:
        total > 1
          ? `Part payment ${pendingInst.installmentNumber ?? ''} of ${total} is due`
          : 'A part payment is due',
      body: "Pay the studio directly by UPI or cash — we'll mark it here once received.",
      action: 'pay_studio_cash',
      amountPaise: pendingInst.amount ?? null,
      installmentId: pendingInst.id,
      installmentNumber: pendingInst.installmentNumber,
      tone: 'gold',
    };
  }

  if (wedding.status === 'delivered') {
    return {
      key: 'w_delivered',
      eyebrow: 'DONE',
      title: 'Everything is delivered',
      body: 'Thank you for trusting us with your wedding.',
      action: 'view_photos',
      tone: 'success',
    };
  }

  return {
    key: 'w_active',
    eyebrow: 'CONFIRMED',
    title: 'Your dates are booked',
    body: 'Open your wedding to see each event, your crew and your photos.',
    action: null,
    tone: 'calm',
  };
}

/** Pay/accept steps outrank waiting states when we can only show one thing. */
export function nextStepUrgency(step: BookingNextStep): number {
  switch (step.action) {
    case 'accept_quote':
      return 100;
    case 'pay_studio_cash':
      return 95;
    case 'view_photos':
      return 60;
    case 'rate':
      return 40;
    default:
      return step.tone === 'danger' ? 80 : 10;
  }
}

/** Customer-facing wedding status labels ("enquiry", not "inquiry"). */
export function customerWeddingStatusLabel(status: WeddingDocument['status'], fallback?: string): string {
  switch (status) {
    case 'inquiry':
      return 'Enquiry received';
    case 'quotation_sent':
      return 'Price ready';
    case 'quotation_accepted':
      return 'Price accepted';
    case 'advance_pending':
      return 'Booking amount due';
    case 'active':
      return 'Confirmed';
    case 'completed':
      return 'Photos in progress';
    case 'delivered':
      return 'Delivered';
    case 'cancelled':
      return 'Cancelled';
    default:
      return fallback ?? String(status);
  }
}

export type PillTone = 'green' | 'gold' | 'warn' | 'dim' | 'red';

/**
 * Short list-pill wording for a booking, derived from the same
 * {@link bookingNextStep} the detail screen shows, so the list and the
 * booking never disagree about what is happening.
 */
export function bookingPill(
  booking: BookingDocument,
  formatAmount: (paise: number | null) => string,
): { label: string; tone: PillTone } {
  const step = bookingNextStep(booking, {
    installments: [],
    hasRated: !!booking.rating,
    photosCount: 0,
  });
  switch (step.key) {
    case 'cancelled':
      return { label: 'Cancelled', tone: 'red' };
    case 'declined':
      return { label: 'Declined', tone: 'red' };
    case 'quote_sent':
      return { label: 'Price ready', tone: 'gold' };
    case 'quote_rejected':
      return { label: 'Revising price', tone: 'warn' };
    case 'quote_draft':
      return { label: 'Preparing price', tone: 'dim' };
    case 'advance_requested':
      return { label: `Advance due ${formatAmount(step.amountPaise ?? null)}`, tone: 'gold' };
    case 'advance_waiting':
      return { label: 'Advance amount coming', tone: 'dim' };
    case 'balance_cash_due':
      return { label: `Payment due ${formatAmount(step.amountPaise ?? null)}`, tone: 'gold' };
    case 'balance_unpaid_legacy':
      return { label: 'Awaiting amount', tone: 'dim' };
    case 'photos_ready_rate':
      return { label: 'Photos ready', tone: 'green' };
    case 'all_done':
      return { label: 'Delivered', tone: 'green' };
    default:
      break;
  }
  if (booking.status === 'in_progress') return { label: 'Live', tone: 'green' };
  if (booking.status === 'completed') return { label: 'Photos in progress', tone: 'green' };
  if (booking.status === 'delivered') return { label: 'Delivered', tone: 'green' };
  if (booking.status === 'pending') return { label: 'Enquiry sent', tone: 'dim' };
  return { label: 'Confirmed', tone: 'gold' };
}
