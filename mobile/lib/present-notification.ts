import { AppState, Platform } from 'react-native';

import { isExpoGo } from './expoRuntime';
import { log } from './log';

export const ALERTS_CHANNEL_ID = 'studio_alerts';

let handlerReady = false;
let channelReady = false;

async function notificationsModule() {
  return import('expo-notifications');
}

/**
 * OS notification-center + lock-screen presentation.
 *
 * Production builds use FCM for background/lock-screen delivery. Expo Go
 * cannot receive FCM, so we write a local notification from the Firestore
 * listener instead — it still appears when the user swipes down the shade,
 * and as a lock-screen banner if the app is backgrounded.
 */
export async function ensureNotificationHandler(): Promise<void> {
  if (handlerReady || Platform.OS === 'web') return;
  try {
    const Notifications = await notificationsModule();
    Notifications.setNotificationHandler({
      handleNotification: async () => {
        const active = AppState.currentState === 'active';
        return {
          shouldShowAlert: !active,
          shouldPlaySound: true,
          shouldSetBadge: true,
          shouldShowBanner: !active,
          shouldShowList: true,
        };
      },
    });
    handlerReady = true;
  } catch (err) {
    log.warn('notification handler setup failed', err);
  }
}

export async function ensureAlertsChannel(): Promise<void> {
  if (channelReady || Platform.OS !== 'android') return;
  try {
    const Notifications = await notificationsModule();
    await Notifications.setNotificationChannelAsync(ALERTS_CHANNEL_ID, {
      name: 'Studio alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 220, 160, 220],
      sound: 'default',
      lockscreenVisibility:
        Notifications.AndroidNotificationVisibility.PUBLIC,
      enableVibrate: true,
      showBadge: true,
    });
    channelReady = true;
  } catch (err) {
    log.warn('notification channel setup failed', err);
  }
}

export async function requestOsNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    await ensureNotificationHandler();
    const Notifications = await notificationsModule();
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const asked = await Notifications.requestPermissionsAsync();
      status = asked.status;
    }
    if (status === 'granted') {
      await ensureAlertsChannel();
    }
    return status === 'granted';
  } catch (err) {
    log.warn('notification permission failed', err);
    return false;
  }
}

export async function presentOsNotification(input: {
  id: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}): Promise<void> {
  if (Platform.OS === 'web') return;
  // Real builds already get a system tray notification from FCM when the app
  // is backgrounded. Scheduling a second local one would duplicate it.
  if (!isExpoGo()) return;
  try {
    await ensureNotificationHandler();
    await ensureAlertsChannel();
    const Notifications = await notificationsModule();
    await Notifications.scheduleNotificationAsync({
      identifier: `fs_${input.id}`,
      content: {
        title: input.title,
        body: input.body,
        data: input.data ?? {},
        sound: true,
        ...(Platform.OS === 'android' ? { channelId: ALERTS_CHANNEL_ID } : {}),
      },
      trigger: null,
    });
  } catch (err) {
    log.warn('present OS notification failed', err);
  }
}
