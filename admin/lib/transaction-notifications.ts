import { FieldValue, type Transaction } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';
import { adminDb, adminMessaging } from './firebase-admin';

export interface StoredNotification {
  id: string; userId: string; title: string; body: string; data: Record<string, string>;
}

/** All caller reads must precede this call; in-app alerts commit with the job. */
export async function enqueueNotifications(tx: Transaction, sourceKey: string, events: StoredNotification[]) {
  const recipients = await Promise.all(events.map(event => tx.get(adminDb.collection('users').doc(event.userId))));
  const active = events.filter((_event, index) => recipients[index].exists && recipients[index].data()?.isActive !== false);
  for (const event of active) {
    tx.create(adminDb.collection('notifications').doc(event.id), {
      userId: event.userId, title: event.title, body: event.body, data: event.data,
      sourceKey, read: false, pushStatus: 'pending', createdAt: FieldValue.serverTimestamp(),
    });
  }
  return active;
}

export async function pendingNotifications(tx: Transaction, sourceKey: string): Promise<StoredNotification[]> {
  const snapshot = await tx.get(adminDb.collection('notifications').where('sourceKey', '==', sourceKey));
  return snapshot.docs.filter(doc => doc.data().pushStatus === 'pending')
    .map(doc => ({ id: doc.id, ...doc.data() } as StoredNotification));
}

/** Push is retried independently of the already-persisted in-app notification. */
export async function deliverStoredNotifications(events: StoredNotification[]): Promise<number> {
  const outcomes = await Promise.allSettled(events.map(async event => {
    const ref = adminDb.collection('notifications').doc(event.id);
    const lease = randomUUID();
    const claimed = await adminDb.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      const current = snapshot.data();
      if (!snapshot.exists || current?.pushStatus !== 'pending' || Number(current?.pushLeaseUntil || 0) > Date.now()) return false;
      tx.update(ref, { pushLease: lease, pushLeaseUntil: Date.now() + 60000 });
      return true;
    });
    if (!claimed) return false;
    try {
      const user = await adminDb.collection('users').doc(event.userId).get();
      const current = await ref.get();
      if (current.data()?.pushStatus !== 'pending' || current.data()?.pushLease !== lease) return false;
      const token = user.data()?.fcmToken;
      if (user.exists && user.data()?.isActive !== false && token) {
        try {
          await adminMessaging.send({
            token, notification: { title: event.title, body: event.body }, data: event.data,
            android: { priority: 'high', notification: { channelId: 'studio_alerts', sound: 'default' } },
            apns: { headers: { 'apns-priority': '10' }, payload: { aps: { sound: 'default', badge: 1 } } },
          });
        } catch (error) {
          const code = (error as { code?: string }).code;
          if (!['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(code || '')) throw error;
        }
      }
      await adminDb.runTransaction(async tx => {
        const latest = await tx.get(ref);
        if (latest.data()?.pushStatus === 'pending' && latest.data()?.pushLease === lease) {
          tx.update(ref, { pushStatus: 'sent', pushLeaseUntil: 0 });
        }
      });
      return true;
    } catch (error) {
      await adminDb.runTransaction(async tx => {
        const latest = await tx.get(ref);
        if (latest.data()?.pushStatus === 'pending' && latest.data()?.pushLease === lease) tx.update(ref, { pushLeaseUntil: 0 });
      });
      throw error;
    }
  }));
  return outcomes.filter(outcome => outcome.status === 'fulfilled' && outcome.value).length;
}
