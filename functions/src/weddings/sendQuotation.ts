import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const inputSchema = z.object({
  weddingId: z.string().min(1),
  totalAmount: z.number().int().nonnegative(),
  notes: z.string().max(4000).default(''),
  eventPrices: z
    .array(
      z.object({
        eventId: z.string().min(1),
        price: z.number().int().nonnegative(),
      }),
    )
    .max(32),
});

export const sendQuotation = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }

    const callerDoc = await db
      .collection('users')
      .doc(request.auth.uid)
      .get();
    if (callerDoc.data()?.role !== 'admin') {
      throw new HttpsError('permission-denied', 'Admin only');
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
    if (
      wedding.status !== 'inquiry' &&
      wedding.status !== 'quotation_sent' &&
      wedding.status !== 'rejected'
    ) {
      throw new HttpsError(
        'failed-precondition',
        `Cannot send quotation when wedding is ${wedding.status}`,
      );
    }

    const nextVersion = (wedding.quotation?.version ?? 0) + 1;

    const batch = db.batch();
    batch.update(weddingRef, {
      status: 'quotation_sent',
      'quotation.status': 'sent',
      'quotation.totalAmount': input.totalAmount,
      'quotation.notes': input.notes,
      'quotation.sentAt': FieldValue.serverTimestamp(),
      'quotation.version': nextVersion,
      updatedAt: FieldValue.serverTimestamp(),
    });

    for (const row of input.eventPrices) {
      batch.update(weddingRef.collection('events').doc(row.eventId), {
        quotedPrice: row.price,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    await batch.commit();

    await sendPushNotification(
      wedding.customerId,
      'Quotation ready',
      'Your wedding quotation is ready to review',
      { type: 'quotation_sent', weddingId: input.weddingId },
    );

    return { success: true, version: nextVersion };
  },
);
