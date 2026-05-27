import * as WebBrowser from 'expo-web-browser';
import { Linking, Alert } from 'react-native';

/**
 * Helpers to drive the local payment gateways:
 *   - `order_test_*` → in-memory test gateway (no real money)
 *   - `payu_*`       → opens our hosted PayU checkout page
 *   - `order_*`      → real Razorpay (handled inline in each pay flow)
 */
export function isTestOrderId(orderId: string | null | undefined): boolean {
  return typeof orderId === 'string' && orderId.startsWith('order_test_');
}

export function isPayUOrderId(orderId: string | null | undefined): boolean {
  return typeof orderId === 'string' && orderId.startsWith('payu_');
}

export function payuCheckoutUrl(txnid: string): string {
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!baseUrl) {
    throw new Error(
      'EXPO_PUBLIC_API_BASE_URL is not configured (mobile/.env).',
    );
  }
  return `${baseUrl.replace(/\/$/, '')}/pay/payu/${encodeURIComponent(txnid)}`;
}

/**
 * Open an external URL reliably on iOS + Android. Uses Safari View Controller
 * (Custom Tabs on Android) via expo-web-browser. The first hit to a Next.js
 * dev route can take 10-20s to compile; the in-app browser shows that as
 * "Loading…" rather than failing.
 */
export async function openExternalUrl(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url, {
      dismissButtonStyle: 'close',
      showTitle: true,
    });
  } catch {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Could not open', `Tried to open:\n${url}`);
    }
  }
}

export async function confirmTestOrder(orderId: string): Promise<void> {
  const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!baseUrl) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL is not configured');
  }
  const res = await fetch(
    `${baseUrl.replace(/\/$/, '')}/api/test-gateway/confirm`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId }),
    },
  );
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
