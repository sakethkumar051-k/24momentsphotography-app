import Razorpay from 'razorpay';
import {
  generatePayUTxnId,
  isPayUEnabled,
  isPayUTxnId,
} from './payu';

export type Gateway = 'payu' | 'razorpay' | 'test';

export interface CreatedOrder {
  id: string;
  amount: number;
  currency: 'INR';
  gateway: Gateway;
}

/**
 * Create a payment "order" id. Picks the gateway in this order:
 *   1. PayU if PAYU_KEY + PAYU_SALT are set — id is `payu_<ts>_<rand>`.
 *      No HTTP call needed; the hosted checkout page builds the form.
 *   2. Razorpay if RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET are set — id is
 *      a real `order_…` from Razorpay.
 *   3. Test mode (no creds) — id is `order_test_<ts>_<rand>`. Pay flows
 *      short-circuit to /api/test-gateway/confirm.
 */
export async function createPaymentOrderUniversal(args: {
  amount: number;
  receipt: string;
}): Promise<CreatedOrder> {
  if (isPayUEnabled()) {
    return {
      id: generatePayUTxnId(),
      amount: args.amount,
      currency: 'INR',
      gateway: 'payu',
    };
  }

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    const id = `order_test_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 9)}`;
    return { id, amount: args.amount, currency: 'INR', gateway: 'test' };
  }
  const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  const order = await razorpay.orders.create({
    amount: args.amount,
    currency: 'INR',
    receipt: args.receipt,
  });
  return {
    id: order.id,
    amount: args.amount,
    currency: 'INR',
    gateway: 'razorpay',
  };
}

export function isTestOrderId(orderId: string | null | undefined): boolean {
  return typeof orderId === 'string' && orderId.startsWith('order_test_');
}

export { isPayUTxnId };
