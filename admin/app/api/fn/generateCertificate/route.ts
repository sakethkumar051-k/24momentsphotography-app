import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { enqueueNotifications, pendingNotifications, deliverStoredNotifications } from '@/lib/transaction-notifications';

const Schema = z.object({
  photographerId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
});

/** A dated certificate is immutable; retrying an issue does not duplicate it. */
export const POST = defineFn(async (ctx, input) => {
  const certificateId = `${input.photographerId}_${input.issuedOn}_association`;
  const ref = adminDb.collection('certificates').doc(certificateId);
  const sourceKey = `certificate_${certificateId}`;
  const events = await adminDb.runTransaction(async tx => {
    const member = await tx.get(adminDb.collection('users').doc(input.photographerId));
    if (!member.exists || member.data()?.role !== 'photographer' || member.data()?.isActive === false) {
      throw new FnError('Choose an active photographer', 400);
    }
    const prior = await tx.get(ref);
    if (prior.exists) return pendingNotifications(tx, sourceKey);
    const studio = await tx.get(adminDb.collection('settings').doc('studio'));
    const notifications = await enqueueNotifications(tx, sourceKey, [{
      id: sourceKey, userId: input.photographerId, title: 'New certificate available',
      body: 'Your studio certificate is ready to download', data: { type: 'certificate_ready' },
    }]);
    tx.create(ref, {
      photographerId: input.photographerId,
      photographerName: String(member.data()?.name || 'Studio photographer'),
      studioName: String(studio.data()?.name || 'Team 24 Moments Photography'),
      templateType: 'association',
      issuedOn: input.issuedOn,
      createdAt: FieldValue.serverTimestamp(),
      issuedByUid: ctx.uid,
    });
    return notifications;
  });
  await deliverStoredNotifications(events);
  return { certificateId, documentPath: `/api/documents/certificates?certificateId=${encodeURIComponent(certificateId)}` };
}, { schema: Schema, requireRole: 'admin' });
