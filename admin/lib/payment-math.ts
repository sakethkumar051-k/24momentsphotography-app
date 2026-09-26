/**
 * Pure payment-math helpers — no Firebase, no I/O, fully unit-testable.
 *
 * Canonical money fields are always in paise (integer).
 * Contract total = quotation.totalAmount ?? price
 * Received = paid advance (status===paid) + paid installments
 * Outstanding = max(0, total - received)
 */

export interface DiscountInput {
  preTotalPaise: number;
  amountPaise?: number;
  percent?: number;
}

export interface DiscountResult {
  ok: true;
  discountPaise: number;
  newTotalPaise: number;
}

export interface DiscountError {
  ok: false;
  reason: 'no_amount' | 'negative' | 'exceeds_total' | 'no_quotation';
}

export function computeDiscount(
  input: DiscountInput,
): DiscountResult | DiscountError {
  if (input.preTotalPaise <= 0) {
    return { ok: false, reason: 'no_quotation' };
  }
  let discount = 0;
  if (input.amountPaise !== undefined) {
    discount = input.amountPaise;
  } else if (input.percent !== undefined) {
    discount = Math.round((input.preTotalPaise * input.percent) / 100);
  } else {
    return { ok: false, reason: 'no_amount' };
  }
  if (discount < 0) return { ok: false, reason: 'negative' };
  if (discount > input.preTotalPaise) {
    return { ok: false, reason: 'exceeds_total' };
  }
  return {
    ok: true,
    discountPaise: discount,
    newTotalPaise: input.preTotalPaise - discount,
  };
}

/** Advance cash that actually cleared — never count requested amounts. */
export function advancePaidPaise(advance?: {
  status?: string | null;
  paidAmount?: number | null;
  amount?: number | null;
} | null): number {
  if (!advance || advance.status !== 'paid') return 0;
  const n = advance.paidAmount ?? advance.amount ?? 0;
  return Math.max(0, Math.round(n));
}

/** Sum of installments that have status === 'paid'. */
export function installmentsPaidPaise(
  installments: Array<{ status?: string | null; amount?: number | null }> = [],
): number {
  return installments.reduce((sum, i) => {
    if (i.status !== 'paid') return sum;
    return sum + Math.max(0, Math.round(i.amount ?? 0));
  }, 0);
}

/** Canonical contract total for a booking/wedding. */
export function contractTotalPaise(doc: {
  price?: number | null;
  quotation?: { totalAmount?: number | null } | null;
}): number {
  const n = doc.quotation?.totalAmount ?? doc.price ?? 0;
  return Math.max(0, Math.round(n));
}

export function computeReceived(input: {
  advance?: {
    status?: string | null;
    paidAmount?: number | null;
    amount?: number | null;
  } | null;
  installments?: Array<{ status?: string | null; amount?: number | null }>;
}): number {
  return (
    advancePaidPaise(input.advance) +
    installmentsPaidPaise(input.installments ?? [])
  );
}

/** A single summary for every display of a wedding's settlement. */
export function weddingPaymentSummary(input: {
  totalPaise: number;
  advance?: {
    status?: string | null;
    paidAmount?: number | null;
    amount?: number | null;
  } | null;
  installments?: Array<{ status?: string | null; amount?: number | null }>;
}) {
  const totalPaise = Math.max(0, Math.round(input.totalPaise));
  const advancePaise = advancePaidPaise(input.advance);
  const installmentsPaise = installmentsPaidPaise(input.installments);
  const receivedPaise = advancePaise + installmentsPaise;
  return {
    totalPaise,
    advancePaise,
    installmentsPaise,
    receivedPaise,
    outstandingPaise: Math.max(0, totalPaise - receivedPaise),
    receivedPercent:
      totalPaise > 0 ? Math.round((receivedPaise / totalPaise) * 100) : 0,
  };
}

/** Keep paise exact in cash-entry fields; never round whole rupees. */
export function paiseForInput(paise: number | null | undefined): string {
  if (paise == null || !Number.isSafeInteger(paise) || paise < 0) return '';
  const whole = Math.floor(paise / 100);
  const cents = paise % 100;
  return cents ? `${whole}.${String(cents).padStart(2, '0')}` : String(whole);
}

export function parseRupeesInput(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const paise = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}

export function computeOutstanding(input: {
  totalPaise: number;
  advance?: {
    status?: string | null;
    paidAmount?: number | null;
    amount?: number | null;
  } | null;
  installments?: Array<{ status?: string | null; amount?: number | null }>;
}): number {
  return Math.max(0, input.totalPaise - computeReceived(input));
}

/**
 * Legacy helper — balance after advance only (no installments).
 * Prefer computeOutstanding when installments exist.
 */
export function computeBalance(
  totalPaise: number,
  advancePaid: number,
): number {
  return Math.max(0, totalPaise - advancePaid);
}

export function discountConsistentWithAdvance(
  newTotalPaise: number,
  advancePaid: number,
): boolean {
  return newTotalPaise >= advancePaid;
}

/** Parse YYYY-MM-DD as local calendar date (avoids UTC off-by-one). */
export function parseLocalDayKey(dayKey: string): Date {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
}

/** YYYY-MM-DD from a Date in local time. */
export function toLocalDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Local noon Timestamp helper for date-only fields. */
export function localNoon(y: number, mZeroBased: number, d: number): Date {
  return new Date(y, mZeroBased, d, 12, 0, 0, 0);
}
