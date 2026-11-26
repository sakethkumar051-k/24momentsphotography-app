import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  DeviceEventEmitter,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useQueryClient } from '@tanstack/react-query';

import { auth, db } from '../lib/firebase';
import { COLORS, FONTS, MAX_FONT_SCALE } from '../constants';
import type { UserDocument } from '../types';
import {
  alreadyOnNotificationTarget,
  coerceNotifData,
  getNotificationVisual,
  hrefForNotification,
} from '../lib/notification-routing';
import { presentOsNotification } from '../lib/present-notification';

export const IN_APP_BANNER_EVENT = 'in-app-message-banner';

export interface InAppBannerPayload {
  id: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

const SHOW_MS = 5200;

export function emitInAppBanner(payload: InAppBannerPayload) {
  DeviceEventEmitter.emit(IN_APP_BANNER_EVENT, payload);
}

/**
 * Instagram-style drop-down for any new alert while the app is open.
 * Firestore is the source of truth so this works in Expo Go without FCM.
 */
export function InAppMessageBanner() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname() ?? '';
  const queryClient = useQueryClient();
  const [uid, setUid] = useState<string | null>(auth.currentUser?.uid ?? null);
  const [role, setRole] = useState<string | undefined>(undefined);
  const [payload, setPayload] = useState<InAppBannerPayload | null>(null);

  const translateY = useRef(new Animated.Value(-140)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const primed = useRef(false);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const lastKey = useRef('');
  const lastAt = useRef(0);

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setUid(u?.uid ?? null);
      if (!u) {
        setRole(undefined);
        setPayload(null);
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'users', u.uid));
        setRole((snap.data() as UserDocument | undefined)?.role);
      } catch {
        setRole(undefined);
      }
    });
  }, []);

  const hide = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -140,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start(() => setPayload(null));
  }, [opacity, translateY]);

  const show = useCallback(
    (next: InAppBannerPayload) => {
      const data = coerceNotifData(next.data);
      const path = pathnameRef.current;
      if (alreadyOnNotificationTarget(path, data)) return;
      const key = `${data.type ?? ''}|${data.weddingId ?? ''}|${data.bookingId ?? ''}|${next.body}`;
      const now = Date.now();
      if (key === lastKey.current && now - lastAt.current < 2500) return;
      lastKey.current = key;
      lastAt.current = now;
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setPayload({ ...next, data });
      translateY.setValue(-140);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          friction: 8,
          tension: 80,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        /* web / no haptics */
      }
      void presentOsNotification({
        id: next.id,
        title: next.title,
        body: next.body,
        data,
      });
      hideTimer.current = setTimeout(hide, SHOW_MS);
    },
    [hide, opacity, translateY],
  );

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(
      IN_APP_BANNER_EVENT,
      (next: InAppBannerPayload) => show(next),
    );
    return () => sub.remove();
  }, [show]);

  useEffect(() => {
    if (!uid) return;
    primed.current = false;
    let fallbackUnsub: (() => void) | undefined;

    const handleSnap = (snap: {
      docChanges: () => Array<{
        type: string;
        doc: { id: string; data: () => Record<string, unknown> };
      }>;
    }) => {
      if (!primed.current) {
        primed.current = true;
        return;
      }
      for (const change of snap.docChanges()) {
        if (change.type !== 'added') continue;
        const raw = change.doc.data() as {
          title?: string;
          body?: string;
          data?: Record<string, string>;
        };
        const data = coerceNotifData(raw.data);
        show({
          id: change.doc.id,
          title: String(raw.title || '24 Moments'),
          body: String(raw.body || data.preview || 'New update'),
          data,
        });
        queryClient.invalidateQueries({ queryKey: ['notifications', uid] });
      }
    };

    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(15),
    );
    const unsub = onSnapshot(q, handleSnap, () => {
      const fallback = query(
        collection(db, 'notifications'),
        where('userId', '==', uid),
        limit(15),
      );
      fallbackUnsub = onSnapshot(fallback, handleSnap, () => {
        primed.current = true;
      });
    });
    return () => {
      unsub();
      fallbackUnsub?.();
    };
  }, [queryClient, show, uid]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 10,
        onPanResponderRelease: (_, g) => {
          if (g.dy < -36 || g.vy < -0.7) hide();
        },
      }),
    [hide],
  );

  if (!payload) return null;

  const href = hrefForNotification(role, payload.data);
  const visual = getNotificationVisual(payload.data?.type);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        {
          paddingTop: Math.max(insets.top, 8) + 4,
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <View {...panResponder.panHandlers}>
        <Pressable
          onPress={() => {
            hide();
            try {
              router.push(href);
            } catch {
              /* ignore */
            }
          }}
          accessibilityRole="button"
          accessibilityLabel={`${payload.title}. ${payload.body}`}
          accessibilityHint="Opens this alert"
          style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
        >
          <View style={styles.avatar}>
            <Ionicons
              name={visual.icon}
              size={20}
              color={COLORS.textPrimary}
            />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {payload.title}
            </Text>
            <Text style={styles.body} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {payload.body}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={COLORS.textTertiary}
          />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 80,
    paddingHorizontal: 12,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 68,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.borderStrong,
    // A soft lift so the floating banner separates from the screen below.
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevatedHi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, minWidth: 0 },
  title: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15.5,
    color: COLORS.textPrimary,
  },
  body: {
    marginTop: 2,
    fontFamily: FONTS.body,
    fontSize: 14,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
});
