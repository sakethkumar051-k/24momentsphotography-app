import * as crypto from 'crypto';

const VERIFY_URLS = {
  test: 'https://test.payu.in/merchant/postservice?form=2',
  prod: 'https://info.payu.in/merchant/postservice?form=2',
} as const;

export type PayUVerifyStatus =
  | 'success' // captured / settled
  | 'failure'
  | 'pending' // in progress
  | 'not_found' // PayU has never seen this txnid
  | 'unknown';

export interface PayUVerifyResult {
  status: PayUVerifyStatus;
  raw: unknown;
  /** PayU's payment id (mihpayid) when available. */
  paymentId?: string;
  /** Settled amount in rupees if PayU returns it. */
  amountRupees?: string;
}

/**
 * Server-to-server verify against PayU. Use it as a safety net when our
 * `surl` callback didn't fire (Safari View Controller dismissed early,
 * laptop unreachable, etc.). PayU's status mapping varies but they always
 * return either `captured`/`success` or `failure` once a txn settles.
 */
export async function verifyPayUTransaction(
  txnid: string,
): Promise<PayUVerifyResult> {
  const key = process.env.PAYU_KEY;
  const salt = process.env.PAYU_SALT;
  if (!key || !salt) {
    return { status: 'unknown', raw: null };
  }
  const command = 'verify_payment';
  const hash = crypto
    .createHash('sha512')
    .update(`${key}|${command}|${txnid}|${salt}`)
    .digest('hex');
  const url =
    process.env.PAYU_MODE === 'prod' ? VERIFY_URLS.prod : VERIFY_URLS.test;

  const body = new URLSearchParams({
    key,
    command,
    var1: txnid,
    hash,
  });

  let json: unknown = null;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    json = await res.json().catch(() => null);
  } catch (err) {
    console.warn('[payu-verify] fetch failed', err);
    return { status: 'unknown', raw: err };
  }

  // PayU response shape (verify_payment, form=2):
  //   { status: 0|1, msg: "...", transaction_details: { [txnid]: {...} } }
  const obj = json as
    | {
        status?: number;
        transaction_details?: Record<string, unknown>;
      }
    | null;
  const details = obj?.transaction_details?.[txnid] as
    | {
        status?: string;
        unmappedstatus?: string;
        mihpayid?: string;
        amt?: string;
        amount?: string;
      }
    | undefined;

  if (!details) {
    return { status: 'not_found', raw: json };
  }

  const rawStatus = (
    details.status ??
    details.unmappedstatus ??
    ''
  ).toLowerCase();

  let status: PayUVerifyStatus = 'unknown';
  if (
    rawStatus === 'success' ||
    rawStatus === 'captured' ||
    rawStatus === 'settled'
  ) {
    status = 'success';
  } else if (
    rawStatus === 'failure' ||
    rawStatus === 'failed' ||
    rawStatus === 'cancelled' ||
    rawStatus === 'userdrop' ||
    rawStatus === 'dropped'
  ) {
    status = 'failure';
  } else if (
    rawStatus === 'pending' ||
    rawStatus === 'in progress' ||
    rawStatus === 'inprogress' ||
    rawStatus === 'initiated'
  ) {
    status = 'pending';
  }

  return {
    status,
    raw: json,
    paymentId: details.mihpayid,
    amountRupees: details.amt ?? details.amount,
  };
}
