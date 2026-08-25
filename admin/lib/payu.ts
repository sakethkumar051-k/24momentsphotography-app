import * as crypto from 'crypto';

/**
 * PayU India integration helpers. PayU's checkout works differently from
 * Razorpay: instead of an SDK + webhook, the customer's browser POSTs a
 * signed form to PayU's hosted page, PayU then 302s back to our `surl`/`furl`
 * with the result. We compute the hash both for the outbound request and to
 * verify the inbound response.
 *
 * Hash formulas (PayU India, the common ones):
 *   request:  sha512(key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||salt)
 *   response: sha512( [additionalCharges|]salt|status|||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key )
 *              ^^^ optional prefix when additionalCharges is in the response
 */

export function isPayUEnabled(): boolean {
  return !!(process.env.PAYU_KEY && process.env.PAYU_SALT);
}

export function payuActionUrl(): string {
  return process.env.PAYU_MODE === 'prod'
    ? 'https://secure.payu.in/_payment'
    : 'https://test.payu.in/_payment';
}

export function isPayUTxnId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith('payu_');
}

export function generatePayUTxnId(): string {
  return `payu_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export interface PayURequestParams {
  key: string;
  txnid: string;
  amount: string; // rupees, two-decimal string
  productinfo: string;
  firstname: string;
  email: string;
  phone: string;
  surl: string;
  furl: string;
  hash: string;
  udf1: string;
  udf2: string;
  udf3: string;
  udf4: string;
  udf5: string;
  service_provider: 'payu_paisa';
  /** Computed PayU action URL — convenience for the form. */
  action: string;
}

/**
 * Builds the PayU request hash + form params. Caller is responsible for
 * passing realistic customer info (PayU rejects requests with empty firstname
 * / email).
 */
export function buildPayURequest(args: {
  txnid: string;
  amountPaise: number;
  productinfo: string;
  firstname: string;
  email: string;
  phone: string;
  /** Origin (scheme + host[:port]) the browser will be redirected back to. */
  callbackOrigin: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
}): PayURequestParams {
  const key = process.env.PAYU_KEY;
  const salt = process.env.PAYU_SALT;
  if (!key || !salt) {
    throw new Error('PayU not configured (PAYU_KEY / PAYU_SALT missing)');
  }
  const amount = (args.amountPaise / 100).toFixed(2);
  const surl = `${args.callbackOrigin.replace(/\/$/, '')}/api/payu/callback`;
  const furl = surl;
  const udf1 = args.udf1 ?? '';
  const udf2 = args.udf2 ?? '';
  const udf3 = args.udf3 ?? '';
  const udf4 = args.udf4 ?? '';
  const udf5 = args.udf5 ?? '';

  // Sanitise characters out of hash-bound fields: pipe is the hash
  // separator, and '&' / quotes / angle brackets are known to make PayU
  // normalise (or reject) values so the echoed response no longer matches
  // the hashed request — surfacing as an opaque "Hash mismatch" on return.
  const safe = (s: string) =>
    s.replace(/[|&<>"']/g, ' ').replace(/\s+/g, ' ').trim();

  const hashString = [
    key,
    args.txnid,
    amount,
    safe(args.productinfo),
    safe(args.firstname),
    safe(args.email),
    safe(udf1),
    safe(udf2),
    safe(udf3),
    safe(udf4),
    safe(udf5),
    '',
    '',
    '',
    '',
    '',
    salt,
  ].join('|');

  const hash = crypto.createHash('sha512').update(hashString).digest('hex');

  return {
    key,
    txnid: args.txnid,
    amount,
    productinfo: safe(args.productinfo),
    firstname: safe(args.firstname),
    email: safe(args.email),
    phone: safe(args.phone),
    surl,
    furl,
    hash,
    udf1: safe(udf1),
    udf2: safe(udf2),
    udf3: safe(udf3),
    udf4: safe(udf4),
    udf5: safe(udf5),
    service_provider: 'payu_paisa',
    action: payuActionUrl(),
  };
}

/**
 * Verify a PayU callback POST body. Accepts either the with-additionalCharges
 * variant or the standard one. Returns the parsed status if the hash matches.
 */
export function verifyPayUCallback(
  body: Record<string, string>,
): { ok: true; status: string } | { ok: false; reason: string } {
  const salt = process.env.PAYU_SALT;
  const key = process.env.PAYU_KEY;
  if (!salt || !key) return { ok: false, reason: 'PayU not configured' };
  if (body.key !== key) return { ok: false, reason: 'Key mismatch' };

  const required = [
    'status',
    'firstname',
    'amount',
    'txnid',
    'key',
    'productinfo',
    'email',
    'hash',
  ];
  for (const r of required) {
    if (!body[r]) return { ok: false, reason: `Missing ${r}` };
  }

  const buildResponseHash = (withAdditional: boolean): string => {
    const segments = [
      ...(withAdditional ? [body.additionalCharges] : []),
      salt,
      body.status,
      '',
      '',
      '',
      '',
      '',
      body.udf5 ?? '',
      body.udf4 ?? '',
      body.udf3 ?? '',
      body.udf2 ?? '',
      body.udf1 ?? '',
      body.email,
      body.firstname,
      body.productinfo,
      body.amount,
      body.txnid,
      body.key,
    ];
    return crypto
      .createHash('sha512')
      .update(segments.join('|'))
      .digest('hex');
  };

  const expectedA =
    typeof body.additionalCharges === 'string' && body.additionalCharges
      ? buildResponseHash(true)
      : null;
  const expectedB = buildResponseHash(false);
  // Timing-safe comparison, consistent with the Razorpay verification paths.
  const hashMatches = (expected: string) =>
    body.hash.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(body.hash), Buffer.from(expected));
  if (
    !hashMatches(expectedB) &&
    (expectedA == null || !hashMatches(expectedA))
  ) {
    return { ok: false, reason: 'Hash mismatch' };
  }

  return { ok: true, status: body.status };
}
