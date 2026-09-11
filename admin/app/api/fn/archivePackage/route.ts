import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn } from '@/lib/api-fn';

const Schema = z.object({
  packageId: z.string().trim().min(1).max(80),
  active: z.boolean(),
});

/**
 * Packages are archived rather than deleted — quotations already sent reference
 * the template, and finance reports read the historic name.
 */
export const POST = defineFn(
  async (ctx, input) => {
    await adminDb
      .collection('packages')
      .doc(input.packageId)
      .set(
        {
          active: input.active,
          updatedAt: FieldValue.serverTimestamp(),
          updatedByUid: ctx.uid,
        },
        { merge: true },
      );
    return { success: true };
  },
  { schema: Schema, requireRole: 'admin' },
);
