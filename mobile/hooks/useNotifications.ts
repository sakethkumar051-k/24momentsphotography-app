import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';

import { ASYNC_STORAGE_KEYS, MAX_NOTIFICATIONS } from '../constants';
import { db } from '../lib/firebase';
import { log } from '../lib/log';
import { useAuth } from './useAuth';

import type { StoredNotification } from '../components/NotificationsList';

/**
 * Read / dismissed state lives on the device because the `notifications`
 * collection is server-write-only (see firestore.rules). The notifications
 * themselves come from Firestore so they survive a reinstall or a new phone —
 * previously they lived only in AsyncStorage and vanished with the app.
 */
interface LocalFlags {
  read: string[];
  dismissed: string[];
}

const EMPTY_FLAGS: LocalFlags = { read: [], dismissed: [] };

async function loadFlags(): Promise<LocalFlags> {
  try {
    const raw = await AsyncStorage.getItem(ASYNC_STORAGE_KEYS.notificationFlags);
    if (!raw) return { ...EMPTY_FLAGS };
    const parsed = JSON.parse(raw) as Partial<LocalFlags>;
    return {
      read: Array.isArray(parsed.read) ? parsed.read : [],
      dismissed: Array.isArray(parsed.dismissed) ? parsed.dismissed : [],
    };
  } catch {
    return { ...EMPTY_FLAGS };
  }
}

async function saveFlags(flags: LocalFlags): Promise<void> {
  // Cap both lists so the record cannot grow without bound on a long-lived
  // install; the oldest ids fall off with the notifications they refer to.
  const trimmed: LocalFlags = {
    read: flags.read.slice(-500),
    dismissed: flags.dismissed.slice(-500),
  };
  await AsyncStorage.setItem(
    ASYNC_STORAGE_KEYS.notificationFlags,
    JSON.stringify(trimmed),
  );
}

/** Foreground FCM messages cached by the root layout before Firestore syncs. */
async function loadLocalQueue(): Promise<StoredNotification[]> {
  try {
    const raw = await AsyncStorage.getItem(ASYNC_STORAGE_KEYS.notifications);
    return raw ? (JSON.parse(raw) as StoredNotification[]) : [];
  } catch {
    return [];
  }
}

function toIsoString(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: unknown }).toDate === 'function'
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      /* fall through */
    }
  }
  if (typeof value === 'object' && value && 'seconds' in value) {
    const seconds = Number((value as { seconds: number }).seconds);
    if (Number.isFinite(seconds)) return new Date(seconds * 1000).toISOString();
  }
  if (typeof value === 'string') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

export function useNotifications() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const {
    data: notifications = [],
    refetch,
    isLoading,
  } = useQuery<StoredNotification[]>({
    queryKey: ['notifications', uid],
    enabled: !!uid,
    refetchInterval: 30_000,
    queryFn: async () => {
      const flags = await loadFlags();
      const dismissed = new Set(flags.dismissed);
      const read = new Set(flags.read);

      let remote: StoredNotification[] = [];
      try {
        const snap = await getDocs(
          query(
            collection(db, 'notifications'),
            where('userId', '==', uid),
            orderBy('createdAt', 'desc'),
            limit(MAX_NOTIFICATIONS),
          ),
        );
        remote = snap.docs.map((d) => {
          const raw = d.data() as {
            title?: string;
            body?: string;
            data?: Record<string, string> | null;
            read?: boolean;
            createdAt?: unknown;
          };
          const data =
            raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
              ? raw.data
              : {};
          return {
            id: d.id,
            title: String(raw.title ?? 'Update'),
            body: String(raw.body ?? ''),
            data,
            receivedAt: toIsoString(raw.createdAt),
            read: raw.read === true || read.has(d.id),
          };
        });
      } catch (err) {
        log.warn('fetch notifications ordered query failed', err);
        try {
          const snap = await getDocs(
            query(
              collection(db, 'notifications'),
              where('userId', '==', uid),
              limit(MAX_NOTIFICATIONS),
            ),
          );
          remote = snap.docs
            .map((d) => {
              const raw = d.data() as {
                title?: string;
                body?: string;
                data?: Record<string, string> | null;
                read?: boolean;
                createdAt?: unknown;
              };
              const data =
                raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data)
                  ? raw.data
                  : {};
              return {
                id: d.id,
                title: String(raw.title ?? 'Update'),
                body: String(raw.body ?? ''),
                data,
                receivedAt: toIsoString(raw.createdAt),
                read: raw.read === true || read.has(d.id),
              };
            })
            .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
        } catch (err2) {
          log.warn('fetch notifications fallback failed', err2);
        }
      }

      const local = (await loadLocalQueue()).map((n) => ({
        ...n,
        read: n.read || read.has(n.id),
      }));

      const seen = new Set(remote.map((n) => n.id));
      const merged = [...remote, ...local.filter((n) => !seen.has(n.id))]
        .filter((n) => !dismissed.has(n.id))
        .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
        .slice(0, MAX_NOTIFICATIONS);

      return merged;
    },
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['notifications', uid] });

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const flags = await loadFlags();
      if (!flags.read.includes(id)) flags.read.push(id);
      await saveFlags(flags);
    },
    onSuccess: invalidate,
  });

  const markAllRead = useMutation({
    mutationFn: async () => {
      const flags = await loadFlags();
      const ids = new Set(flags.read);
      notifications.forEach((n) => ids.add(n.id));
      await saveFlags({ ...flags, read: [...ids] });
    },
    onSuccess: invalidate,
  });

  const deleteNotification = useMutation({
    mutationFn: async (id: string) => {
      const flags = await loadFlags();
      if (!flags.dismissed.includes(id)) flags.dismissed.push(id);
      await saveFlags(flags);

      // Also drop it from the local foreground-push queue so it cannot come
      // back on the next merge.
      const local = await loadLocalQueue();
      await AsyncStorage.setItem(
        ASYNC_STORAGE_KEYS.notifications,
        JSON.stringify(local.filter((n) => n.id !== id)),
      );
    },
    onSuccess: invalidate,
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  return {
    notifications,
    unreadCount,
    markAllRead,
    deleteNotification,
    markRead,
    refetch,
    isLoading,
  };
}
