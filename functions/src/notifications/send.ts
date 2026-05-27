import { db, messaging } from '../lib/admin';

/**
 * Send a notification to a single user. Records a notification document
 * regardless of FCM delivery so the user can see it inside the app.
 */
export async function sendPushNotification(
  userId: string,
  title: string,
  body: string,
  data: Record<string, string>,
): Promise<void> {
  try {
    const userDoc = await db.collection('users').doc(userId).get();
    if (!userDoc.exists) {
      console.warn(`sendPushNotification: user ${userId} not found`);
      return;
    }
    const fcmToken = userDoc.data()?.fcmToken;

    // Persist notification first so the user always has a record, even when
    // the push fails (no FCM token yet, expired token, etc.).
    await db
      .collection('notifications')
      .add({
        userId,
        title,
        body,
        data,
        read: false,
        createdAt: new Date(),
      })
      .catch((err) =>
        console.warn('failed to persist notification', userId, err),
      );

    if (!fcmToken) {
      return;
    }

    try {
      await messaging.send({ token: fcmToken, notification: { title, body }, data });
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: string }).code)
          : '';
      // Stale tokens — clear so we stop trying.
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        await db
          .collection('users')
          .doc(userId)
          .update({ fcmToken: null })
          .catch(() => {});
      } else {
        console.warn('FCM send failed', userId, code, err);
      }
    }
  } catch (error) {
    console.error(`sendPushNotification failed for user ${userId}:`, error);
  }
}

/**
 * Send the same notification to every active admin in one batch.
 */
export async function notifyAllAdmins(
  title: string,
  body: string,
  data: Record<string, string>,
): Promise<void> {
  const adminsSnap = await db
    .collection('users')
    .where('role', '==', 'admin')
    .get();
  await Promise.all(
    adminsSnap.docs.map((d) => sendPushNotification(d.id, title, body, data)),
  );
}
