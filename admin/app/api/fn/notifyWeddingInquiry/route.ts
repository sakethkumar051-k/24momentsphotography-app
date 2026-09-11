import { z } from 'zod';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';

const Schema = z.object({
  weddingId: z.string().min(1),
});

/** Ping every admin after a customer submits a wedding inquiry. */
export const POST = defineFn(
  async (ctx, input) => {
    const snap = await adminDb.collection('weddings').doc(input.weddingId).get();
    if (!snap.exists) throw new FnError('Inquiry not found', 404);
    const wedding = snap.data()!;
    if (wedding.customerId !== ctx.uid && ctx.role !== 'admin') {
      throw new FnError('Not your inquiry', 403);
    }
    const couple =
      wedding.brideName && wedding.groomName
        ? `${wedding.brideName} & ${wedding.groomName}`
        : String(wedding.customerName || 'A couple');
    await notifyAllAdmins(
      'New wedding inquiry',
      `${couple} sent a wedding inquiry`,
      { type: 'wedding_inquiry', weddingId: input.weddingId },
    );
    return { success: true };
  },
  { schema: Schema, requireRole: ['customer', 'admin'] },
);
