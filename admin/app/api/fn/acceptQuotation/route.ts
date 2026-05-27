import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';

const Schema = z.object({ weddingId: z.string().min(1) });

export const POST = defineFn(
  async (ctx, input) => {
    const ref = adminDb.collection('weddings').doc(input.weddingId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Wedding not found', 404);
    const wedding = snap.data()!;
    if (wedding.customerId !== ctx.uid) {
      throw new FnError('Not your wedding', 403);
    }
    if (wedding.quotation?.status !== 'sent') {
      throw new FnError('Quotation is not ready to accept', 409);
    }
    await ref.update({
      status: 'quotation_accepted',
      'quotation.status': 'accepted',
      'quotation.acceptedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    await notifyAllAdmins(
      'Quotation accepted',
      `${wedding.customerName ?? 'Customer'} accepted the quotation for their wedding`,
      { type: 'quotation_accepted', weddingId: input.weddingId },
    );
    return { success: true };
  },
  { schema: Schema },
);
