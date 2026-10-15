// Server-only push notification helpers. Mirrors the legacy
// functions/src/notifications/send.ts but uses the Next.js admin SDK
// instances. Used in API routes anywhere we used to call sendPushNotification
// from inside a Cloud Function.
import { adminDb, adminMessaging } from './firebase-admin';

const CHANNEL_ID = 'studio_alerts';

function stringifyData(
  data: Record<string, string> | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (v == null) continue;
    out[k] = String(v);
  }
  return out;
}

export async function sendPushNotification(
  userId: string,
  title: string,
  body: string,
  data: Record<string, string>,
): Promise<void> {
  try {
    const userDoc = await adminDb.collection('users').doc(userId).get();
    if (!userDoc.exists) {
      console.warn(`sendPushNotification: user ${userId} not found`);
      return;
    }
    if (userDoc.data()?.isActive === false) return;
    const fcmToken = userDoc.data()?.fcmToken as string | null | undefined;
    const payload = stringifyData(data);

    // Persist the notification first so the user always has a record, even
    // when the push delivery fails or no FCM token is registered.
    await adminDb
      .collection('notifications')
      .add({
        userId,
        title,
        body,
        data: payload,
        read: false,
        createdAt: new Date(),
      })
      .catch((err) =>
        console.warn('failed to persist notification', userId, err),
      );

    if (!fcmToken) return;

    try {
      await adminMessaging.send({
        token: fcmToken,
        notification: { title, body },
        data: payload,
        android: {
          priority: 'high',
          notification: {
            channelId: CHANNEL_ID,
            sound: 'default',
            priority: 'high',
            defaultVibrateTimings: true,
            visibility: 'public',
          },
        },
        apns: {
          headers: { 'apns-priority': '10' },
          payload: {
            aps: {
              sound: 'default',
              badge: 1,
              contentAvailable: true,
            },
          },
        },
      });
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: string }).code)
          : '';
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        await adminDb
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

export async function notifyAllAdmins(
  title: string,
  body: string,
  data: Record<string, string>,
): Promise<void> {
  const adminsSnap = await adminDb
    .collection('users')
    .where('role', '==', 'admin')
    .get();
  await Promise.all(
    adminsSnap.docs.map((d) => sendPushNotification(d.id, title, body, data)),
  );
}
