/**
 * Same-origin wrapper to call our /api/fn/{name} routes from the admin web
 * app. The admin uses the firebase-token session cookie so we don't need
 * an explicit Bearer header here.
 *
 * Drop-in replacement for `httpsCallable(functions, name)({...})`. Use as:
 *
 *   const result = await callFn<{ orderId: string }>('createPaymentOrder', {
 *     bookingId,
 *   });
 */
export async function callFn<TOutput = unknown, TInput = unknown>(
  name: string,
  input?: TInput,
): Promise<TOutput> {
  const res = await fetch(`/api/fn/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input ?? {}),
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json() as Promise<TOutput>;
}
