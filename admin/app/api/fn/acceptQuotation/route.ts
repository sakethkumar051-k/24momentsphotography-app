import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';

const Schema = z.object({
  weddingId: z.string().min(1),
  expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
});

export const POST = defineFn(async (ctx, input) => {
  const ref = adminDb.collection('weddings').doc(input.weddingId);
  const outcome = await adminDb.runTransaction(async transaction => {
    const snap = await transaction.get(ref);
    if (!snap.exists) throw new FnError('Wedding not found', 404);
    const wedding = snap.data()!;
    const byStudio = ctx.role === 'admin';
    if (wedding.customerId !== ctx.uid && !byStudio) throw new FnError('Not your wedding', 403);
    const version = wedding.quotation?.version ?? 0;
    // Older apps did not send a version. They may accept an initial quotation,
    // but must update to review revised terms explicitly before acceptance.
    if ((input.expectedVersion !== undefined && input.expectedVersion !== version) || (input.expectedVersion === undefined && version > 1)) {
      throw new FnError('This quotation changed. Open the latest version before accepting; update the app if needed.', 409);
    }
    if (wedding.quotation?.status === 'accepted') return { changed: false, version, customerName: wedding.customerName };
    if (wedding.quotation?.status !== 'sent' || wedding.status !== 'quotation_sent') throw new FnError('Quotation is not ready to accept', 409);
    transaction.update(ref, {
      status: 'quotation_accepted',
      'quotation.status': 'accepted',
      'quotation.acceptedAt': FieldValue.serverTimestamp(),
      // Walk-in customers have no app login; the studio records their agreement.
      ...(byStudio ? { 'quotation.acceptedBy': 'studio', 'quotation.acceptedByUid': ctx.uid } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { changed: true, version, customerName: wedding.customerName, byStudio };
  });
  // Only the transaction that performs the transition sends the notice.
  if (outcome.changed && !('byStudio' in outcome && outcome.byStudio)) await notifyAllAdmins(
    'Quotation accepted',
    `${outcome.customerName ?? 'Customer'} accepted the quotation for their wedding`,
    { type: 'quotation_accepted', weddingId: input.weddingId },
  );
  return { success: true, version: outcome.version };
}, { schema: Schema });
