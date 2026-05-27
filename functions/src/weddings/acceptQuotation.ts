import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { notifyAllAdmins } from '../notifications/send';

const inputSchema = z.object({
  weddingId: z.string().min(1),
});

export const acceptQuotation = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }

    let input: z.infer<typeof inputSchema>;
    try {
      input = inputSchema.parse(request.data);
    } catch {
      throw new HttpsError('invalid-argument', 'Invalid input');
    }

    const weddingRef = db.collection('weddings').doc(input.weddingId);
    const weddingSnap = await weddingRef.get();
    if (!weddingSnap.exists) {
      throw new HttpsError('not-found', 'Wedding not found');
    }
    const wedding = weddingSnap.data()!;
    if (wedding.customerId !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Not your wedding');
    }
    if (wedding.quotation?.status !== 'sent') {
      throw new HttpsError(
        'failed-precondition',
        'Quotation is not ready to accept',
      );
    }

    await weddingRef.update({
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
);
