import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';

const Schema = z.object({
  uid: z.string().min(1),
  role: z.enum(['photographer', 'customer', 'editor', 'videographer', 'team_lead']),
});

export const POST = defineFn(
  async (_ctx, input) => {
    try {
      await adminAuth.setCustomUserClaims(input.uid, { role: input.role });
      await adminDb.collection('users').doc(input.uid).update({
        role: input.role,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { success: true };
    } catch (err) {
      console.error('setUserRole error', err);
      throw new FnError('Operation failed', 500);
    }
  },
  { schema: Schema, requireRole: 'admin' },
);
