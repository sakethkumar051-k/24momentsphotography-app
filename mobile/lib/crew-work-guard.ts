import { Alert, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { doc, getDoc } from 'firebase/firestore';

import { db } from './firebase';
import { ASYNC_STORAGE_KEYS } from '../constants';

export const LOCATION_OFF_NOTICE =
  'Location is off — the studio can’t confirm your arrival. Your work is still being recorded.';

export function openAppSettings(): void {
  void Linking.openSettings().catch(() =>
    Alert.alert('Could not open settings', 'Open Settings on your phone and find 24 Moments.'),
  );
}

/**
 * Ask for foreground location before a shoot starts. Never blocks work: the
 * caller starts the job either way and shows LOCATION_OFF_NOTICE when this
 * resolves false. The first time, a short explanation is shown before the OS
 * prompt so crew know why it is being asked for.
 */
export async function requestWorkLocation(): Promise<boolean> {
  try {
    const current = await Location.getForegroundPermissionsAsync();
    if (current.status === 'granted') return true;
    if (current.status === 'undetermined') {
      await new Promise<void>(resolve =>
        Alert.alert(
          'Location while you work',
          'We use your location only while you’re on an assigned shoot, to confirm your arrival at the venue. Tracking stops when you complete the job.',
          [{ text: 'Continue', onPress: () => resolve() }],
          { cancelable: true, onDismiss: () => resolve() },
        ),
      );
    } else if (current.canAskAgain === false) {
      return false;
    }
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

export interface ActiveWorkPointer {
  logId: string;
  /** Booking id, or `${weddingId}:${eventId}` for a wedding function. */
  key: string;
  href: string;
  /** True when the server confirmed the other job is still running. */
  verified?: boolean;
}

function hrefForKey(key: string): string {
  const [weddingId, eventId] = key.split(':');
  return eventId
    ? `/(photographer)/wedding-event/${weddingId}/${eventId}`
    : `/(photographer)/job/${key}`;
}

export async function clearActiveWorkPointer(): Promise<void> {
  await AsyncStorage.multiRemove([
    ASYNC_STORAGE_KEYS.activeWorkLogId,
    ASYNC_STORAGE_KEYS.activeBookingId,
  ]);
}

/**
 * The device keeps a single "active job" pointer. It can outlive the job (the
 * studio completed it, it was cancelled, the crew member was unassigned), so
 * before it blocks a new start we confirm the job is genuinely still running.
 * Stale pointers are cleared and null is returned.
 */
export async function findOtherActiveWork(
  currentKey: string,
  uid: string,
): Promise<ActiveWorkPointer | null> {
  const [[, logId], [, key]] = await AsyncStorage.multiGet([
    ASYNC_STORAGE_KEYS.activeWorkLogId,
    ASYNC_STORAGE_KEYS.activeBookingId,
  ]);
  if (!logId) return null;
  if (key === currentKey) return null;
  if (!key) {
    await clearActiveWorkPointer();
    return null;
  }
  const pointer = { logId, key, href: hrefForKey(key) };
  let stillActive: boolean;
  try {
    const [weddingId, eventId] = key.split(':');
    const parentRef = eventId
      ? doc(db, 'weddings', weddingId, 'events', eventId)
      : doc(db, 'bookings', key);
    const [logSnap, parentSnap] = await Promise.all([
      getDoc(doc(db, 'workLogs', logId)).catch(() => null),
      getDoc(parentRef),
    ]);
    const log = logSnap?.exists() ? logSnap.data() : null;
    const logOpen = !logSnap || (!!log && !log.submittedAt && (!log.photographerId || log.photographerId === uid));
    stillActive = parentSnap.exists() && parentSnap.data()?.status === 'in_progress' && logOpen;
  } catch (error) {
    const code = (error as { code?: string } | null)?.code ?? '';
    // Losing access means the studio removed this person from that job.
    // Any other failure (offline) keeps the pointer; the alert offers a way out.
    if (!/permission-denied|not-found/.test(code)) return { ...pointer, verified: false };
    stillActive = false;
  }
  if (!stillActive) {
    await clearActiveWorkPointer();
    return null;
  }
  return { ...pointer, verified: true };
}

/**
 * Resolve to true when the caller may start the new job. Shows a choice when
 * another job still looks active: open it, or confirm it is finished (which
 * clears the device pointer; the server-side work log is untouched).
 */
export async function confirmStartWithActiveWork(
  pointer: ActiveWorkPointer,
  openActive: (href: string) => void,
): Promise<boolean> {
  return new Promise<boolean>(resolve => {
    // When the studio confirms the other job is still running, the only safe
    // path is to finish it first; otherwise its hours could not be logged.
    const buttons: Parameters<typeof Alert.alert>[2] = [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Open active job', onPress: () => { resolve(false); openActive(pointer.href); } },
    ];
    if (!pointer.verified) {
      buttons.push({
        text: 'It’s finished — continue',
        style: 'destructive',
        onPress: () => { void clearActiveWorkPointer().catch(() => {}).finally(() => resolve(true)); },
      });
    }
    Alert.alert(
      'Another job is still running',
      pointer.verified
        ? 'Complete your other job first (Complete & log hours), then start this one.'
        : 'This phone is recording another job. Complete it first, or if it has already finished, continue here.',
      buttons,
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
