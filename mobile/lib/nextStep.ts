import type {
  AdvanceStatus,
  BookingDocument,
  BookingQuotation,
  InstallmentDocument,
  ProgressStage,
} from '../types';

export type NextStepTone = 'gold' | 'calm' | 'success' | 'danger';

export type NextStepAction =
  | 'accept_quote'
  | 'pay_advance'
  | 'pay_balance'
  | 'pay_installment'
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

/**
 * Single source of truth for "the one thing the customer should do next"
 * on a booking. Pure — no Firestore, no React.
 */
export function bookingNextStep(
  booking: BookingDocument,
  opts: { installments: InstallmentDocument[]; hasRated: boolean; photosCount: number },
): BookingNextStep {
  const quotation: BookingQuotation | undefined = booking.quotation;
  const usesV2 = !!quotation;
  const qStatus = quotation?.status;
  const advanceStatus: AdvanceStatus = booking.advance?.status ?? 'not_requested';
  const unlocked = !usesV2 || advanceStatus === 'paid';

  // ── V2 flow: quotation → advance → lifecycle ─────────────────
  if (usesV2 && !unlocked) {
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

  if (usesV2 && advanceStatus !== 'paid' && qStatus === 'accepted') {
    if (advanceStatus === 'requested') {
      return {
        key: 'advance_requested',
        eyebrow: 'STEP 2 · ADVANCE',
        title: 'Pay your advance to confirm the date',
        body: 'Your full dashboard unlocks right after. The rest can be paid in installments later.',
        action: 'pay_advance',
        amountPaise: booking.advance?.amount ?? null,
        tone: 'gold',
      };
    }
    return {
      key: 'advance_waiting',
      eyebrow: 'STEP 2 · ADVANCE',
      title: 'Advance request coming',
      body: 'You accepted the quotation. The studio will now send your advance payment request.',
      action: null,
      tone: 'calm',
    };
  }

  // ── Legacy flow (no quotation): direct balance payment ───────
  if (!usesV2) {
    if (booking.paymentStatus === 'requested') {
      return {
        key: 'balance_requested',
        eyebrow: 'PAYMENT',
        title: 'Payment requested',
        body: 'Tap below to complete your payment through our secure gateway.',
        action: 'pay_balance',
        amountPaise: booking.price ?? null,
        tone: 'gold',
      };
    }
    if (booking.paymentStatus === 'failed') {
      return {
        key: 'balance_failed',
        eyebrow: 'PAYMENT',
        title: 'Payment did not go through',
        body: 'No money was deducted for failed attempts. Please try again.',
        action: 'pay_balance',
        amountPaise: booking.price ?? null,
        tone: 'danger',
      };
    }
  }

  // ── Unlocked lifecycle ───────────────────────────────────────
  const pendingInst = firstRequestedInstallment(opts.installments ?? []);
  if (pendingInst) {
    const total = booking.totalInstallments ?? (opts.installments?.length || 0);
    return {
      key: 'installment_due',
      eyebrow: 'PAYMENT',
      title:
        total > 1
          ? `Installment ${pendingInst.installmentNumber ?? ''} of ${total} is due`
          : 'An installment is due',
      body: 'Secure payments accepted via UPI, cards and netbanking.',
      action: 'pay_installment',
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
      title: 'Awaiting payment request',
      body: 'The studio will send your payment request shortly. Nothing to do right now.',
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
