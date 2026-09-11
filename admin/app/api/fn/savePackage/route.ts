import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn } from '@/lib/api-fn';

const LineItem = z.object({
  label: z.string().trim().min(1).max(120),
  amount: z.number().int().min(0).max(100_000_000),
});

const Schema = z.object({
  packageId: z.string().trim().min(1).max(80).nullish(),
  name: z.string().trim().min(1).max(120),
  /** 'wedding' templates show on wedding quotations, 'booking' on single sessions. */
  kind: z.enum(['wedding', 'booking']),
  description: z.string().trim().max(600).optional().default(''),
  lineItems: z.array(LineItem).min(1).max(40),
  advancePct: z.number().int().min(0).max(100).optional().default(30),
  active: z.boolean().optional().default(true),
});

/**
 * Reusable price templates. Quotation builders read these so the studio picks a
 * package instead of retyping line items (and mistyping amounts) every time.
 */
export const POST = defineFn(
  async (ctx, input) => {
    const totalAmount = input.lineItems.reduce((sum, i) => sum + i.amount, 0);
    const payload = {
      name: input.name,
      kind: input.kind,
      description: input.description,
      lineItems: input.lineItems,
      totalAmount,
      advancePct: input.advancePct,
      active: input.active,
      updatedAt: FieldValue.serverTimestamp(),
      updatedByUid: ctx.uid,
    };

    if (input.packageId) {
      await adminDb
        .collection('packages')
        .doc(input.packageId)
        .set(payload, { merge: true });
      return { success: true, packageId: input.packageId };
    }

    const ref = await adminDb.collection('packages').add({
      ...payload,
      createdAt: FieldValue.serverTimestamp(),
      createdByUid: ctx.uid,
    });
    return { success: true, packageId: ref.id };
  },
  { schema: Schema, requireRole: 'admin' },
);
