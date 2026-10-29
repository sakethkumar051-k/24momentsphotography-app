import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { notifyAllAdmins } from '../notifications/send';

const inputSchema = z.object({
  weddingId: z.string().min(1),
  expectedVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
});

export const acceptQuotation = onCall({ region: 'asia-south1' }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Must be signed in');
  let input: z.infer<typeof inputSchema>;
  try { input = inputSchema.parse(request.data); }
  catch { throw new HttpsError('invalid-argument', 'Invalid input'); }
  const uid = request.auth.uid;
  const ref = db.collection('weddings').doc(input.weddingId);
  const outcome = await db.runTransaction(async transaction => {
    const snap = await transaction.get(ref);
    if (!snap.exists) throw new HttpsError('not-found', 'Wedding not found');
    const wedding = snap.data()!;
    if (wedding.customerId !== uid) throw new HttpsError('permission-denied', 'Not your wedding');
    const version = wedding.quotation?.version ?? 0;
    // Initial quotes remain compatible with old apps; revised terms require a version.
    if ((input.expectedVersion !== undefined && input.expectedVersion !== version) || (input.expectedVersion === undefined && version > 1)) {
      throw new HttpsError('failed-precondition', 'This quotation changed. Open the latest version before accepting; update the app if needed.');
    }
    if (wedding.quotation?.status === 'accepted') return { changed: false, version, customerName: wedding.customerName };
    if (wedding.quotation?.status !== 'sent' || wedding.status !== 'quotation_sent') throw new HttpsError('failed-precondition', 'Quotation is not ready to accept');
    transaction.update(ref, {
      status: 'quotation_accepted',
      'quotation.status': 'accepted',
      'quotation.acceptedAt': FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { changed: true, version, customerName: wedding.customerName };
  });
  if (outcome.changed) await notifyAllAdmins(
    'Quotation accepted',
    `${outcome.customerName ?? 'Customer'} accepted the quotation for their wedding`,
    { type: 'quotation_accepted', weddingId: input.weddingId },
  );
  return { success: true, version: outcome.version };
});
