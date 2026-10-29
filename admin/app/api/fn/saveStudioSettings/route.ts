import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn } from '@/lib/api-fn';
import { isValidGstin, isValidIndianMobile } from '@/lib/validators';

const optionalMobile = z
  .string()
  .trim()
  .max(24)
  .refine((s) => !s || isValidIndianMobile(s), {
    message: 'Enter a valid 10-digit Indian mobile number',
  });

const Schema = z.object({
  name: z.string().trim().min(1).max(80),
  phone: optionalMobile,
  whatsapp: optionalMobile,
  hours: z.string().trim().max(120),
  ownerName: z.string().trim().max(100).optional(),
  aboutText: z.string().trim().max(1200).optional(),
  // Optional for older clients; an explicit blank removes the displayed ID.
  upiId: z.string().trim().max(120).refine(
    value => !value || /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/.test(value),
    { message: 'Enter a UPI ID such as studio@bank, without a payment link' },
  ).optional(),
  addressLine: z.string().trim().max(200).optional().default(''),
  gstin: z
    .string()
    .trim()
    .max(20)
    .optional()
    .default('')
    .refine((s) => !s || isValidGstin(s), {
      message: 'Enter a valid 15-character GSTIN',
    }),
  state: z.string().trim().max(80).optional().default(''),
  stateCode: z.string().trim().max(2).optional().default(''),
  /** Default advance percentage suggested when raising an advance request. */
  defaultAdvancePct: z.number().int().min(5).max(80).optional().default(30),
  invoicePrefix: z.string().trim().max(10).optional().default('TM'),
});

/**
 * Studio-wide configuration. The customer app reads `settings/studio` for the
 * support phone shown on its "Need help?" card, so this is the single place a
 * changed number needs to be updated.
 */
export const POST = defineFn(
  async (ctx, input) => {
    const gstin = (input.gstin ?? '').toUpperCase();
    const stateCode = (input.stateCode || gstin.slice(0, 2) || '').padStart(
      2,
      '0',
    );
    await adminDb
      .collection('settings')
      .doc('studio')
      .set(
        {
          ...input,
          gstin,
          stateCode: stateCode === '00' ? '' : stateCode,
          updatedAt: FieldValue.serverTimestamp(),
          updatedByUid: ctx.uid,
        },
        { merge: true },
      );
    return { success: true };
  },
  { schema: Schema, requireRole: 'admin' },
);
