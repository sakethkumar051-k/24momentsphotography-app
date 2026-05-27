/**
 * Browser-side helpers for the local payment gateways. Use in admin
 * hosted-checkout pages to skip Razorpay when the order id is for
 * the test gateway or PayU.
 */
export function isTestOrderId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith('order_test_');
}

export function isPayUOrderId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith('payu_');
}

export function payuCheckoutPath(txnid: string): string {
  return `/pay/payu/${encodeURIComponent(txnid)}`;
}

export async function confirmTestOrder(orderId: string): Promise<void> {
  const res = await fetch('/api/test-gateway/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId }),
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
}
