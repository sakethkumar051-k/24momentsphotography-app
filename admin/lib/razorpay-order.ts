/**
 * Fetches an order's authoritative amount from Razorpay. The checkout widget
 * charges the ORDER's amount — any amount we compute or display locally is
 * only a fallback for test mode (locally-minted `order_test_*` ids), so
 * anything user-facing about "how much" should prefer this value.
 *
 * Returns null whenever we can't get an authoritative number (test mode,
 * missing creds, gateway error) — callers fall back to their computed amount.
 */
export async function fetchRazorpayOrderAmount(
  orderId: string | null | undefined,
): Promise<number | null> {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret || !orderId || !orderId.startsWith('order_')) {
    return null;
  }
  try {
    const res = await fetch(`https://api.razorpay.com/v1/orders/${orderId}`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { amount?: unknown };
    return typeof data.amount === 'number' ? data.amount : null;
  } catch {
    return null;
  }
}
