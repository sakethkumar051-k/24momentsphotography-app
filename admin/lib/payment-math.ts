/**
 * Pure payment-math helpers — no Firebase, no I/O, fully unit-testable.
 *
 * Used by the discount/edit/cancel API endpoints AND the admin UI to compute
 * derived totals from the canonical fields (quotation.totalAmount, advance.paidAmount).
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

/**
 * Compute the discount amount in paise from either a flat amount or a percent
 * of the pre-discount total. Returns the new total or a typed error.
 *
 * Rounding: percent → nearest paise (Math.round) so we don't fractional-paise.
 */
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

/**
 * Compute the balance (full price − advance paid). Floors at zero so we
 * never request a negative payment.
 */
export function computeBalance(
  totalPaise: number,
  advancePaidPaise: number,
): number {
  return Math.max(0, totalPaise - advancePaidPaise);
}

/**
 * Whether a discount of the given size is consistent with the advance already
 * paid. If the new total would be smaller than what the customer has already
 * sent, the studio needs to refund first.
 */
export function discountConsistentWithAdvance(
  newTotalPaise: number,
  advancePaidPaise: number,
): boolean {
  return newTotalPaise >= advancePaidPaise;
}
