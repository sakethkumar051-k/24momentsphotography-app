import 'react-native-gesture-handler';
import { notificationStorageKey, serializeNotificationUpdate } from '../lib/notification-storage';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import '../lib/firebase';
import React, { useEffect, useRef } from 'react';
import { View, Animated, StyleSheet, Easing } from 'react-native';
import BrandLogo from '../components/branding/BrandLogo';
import { Stack, router as globalRouter } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  useFonts,
  Outfit_400Regular,
  Outfit_600SemiBold,
  Outfit_700Bold,
} from '@expo-google-fonts/outfit';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
} from '@expo-google-fonts/inter';
import {
  Newsreader_500Medium,
  Newsreader_500Medium_Italic,
  Newsreader_600SemiBold,
} from '@expo-google-fonts/newsreader';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import { isExpoGo } from '../lib/expoRuntime';
import { COLORS, ASYNC_STORAGE_KEYS, MAX_NOTIFICATIONS } from '../constants';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import OfflineScreen from '../components/OfflineScreen';
import type { StoredNotification } from '../components/NotificationsList';
import {
  emitInAppBanner,
  InAppMessageBanner,
} from '../components/InAppMessageBanner';
import { hrefForNotification } from '../lib/notification-routing';
import {
  ensureNotificationHandler,
  requestOsNotificationPermission,
} from '../lib/present-notification';
import { applyOtaIfAvailable } from '../lib/ota';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      retry: 2,
    },
  },
});

function AnimatedSplash() {
  const scale = useRef(new Animated.Value(0.3)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const subtitleOpacity = useRef(new Animated.Value(0)).current;
  const dotScale = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.spring(scale, {
          toValue: 1,
          tension: 60,
          friction: 8,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(subtitleOpacity, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
      Animated.loop(
        Animated.sequence([
          Animated.timing(dotScale, {
            toValue: 1,
            duration: 600,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(dotScale, {
            toValue: 0.6,
            duration: 600,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          }),
        ])
      ),
    ]).start();
  }, []);

  return (
    <View style={styles.splashContainer}>
      <Animated.View style={{ alignItems: 'center', transform: [{ scale }], opacity }}>
        <BrandLogo variant="splash" />
      </Animated.View>
      <Animated.View
        style={[
          styles.loadingDot,
          { transform: [{ scale: dotScale }], opacity: subtitleOpacity },
        ]}
      />
    </View>
  );
}

function RootLayoutInner() {
  const { loading, userDoc, user } = useAuth();
  const openedFromTray = useRef(false);
  const { online, checking, refresh } = useNetworkStatus();

  useEffect(() => {
    // Booking/detail query keys may be shared across sessions. Clear their
    // data before a new account's profile finishes loading.
    queryClient.clear();
  }, [user?.uid]);

  useEffect(() => {
    void applyOtaIfAvailable();
  }, []);

  useEffect(() => {
    void ensureNotificationHandler();
    if (!loading && userDoc) {
      void requestOsNotificationPermission();
    }
  }, [loading, userDoc]);

  useEffect(() => {
    if (loading) return;
    const role = userDoc?.role;
    let unsubResponse: { remove: () => void } | undefined;
    (async () => {
      try {
        const Notifications = await import('expo-notifications');
        const go = (data: Record<string, string> | undefined) => {
          if (!data) return;
          const href = hrefForNotification(role, data);
          setTimeout(() => {
            try {
              globalRouter.push(href);
            } catch {
              /* ignore */
            }
          }, 350);
        };
        unsubResponse = Notifications.addNotificationResponseReceivedListener(
          (response) => {
            const data = (response.notification.request.content.data ??
              {}) as Record<string, string>;
            go(data);
          },
        );
        if (!openedFromTray.current) {
          const last = await Notifications.getLastNotificationResponseAsync();
          const date = last?.notification?.date;
          const age =
            typeof date === 'number'
              ? Date.now() - date
              : date
                ? Date.now() - new Date(date).getTime()
                : Infinity;
          if (last && age < 20_000) {
            openedFromTray.current = true;
            go(
              (last.notification.request.content.data ?? {}) as Record<
                string,
                string
              >,
            );
          }
        }
      } catch {
        /* Expo Go / missing native module */
      }
    })();
    return () => unsubResponse?.remove();
  }, [loading, userDoc?.role]);

  useEffect(() => {
    if (isExpoGo()) return;
    void import('@react-native-firebase/crashlytics')
      .then((mod) => mod.setCrashlyticsCollectionEnabled(mod.getCrashlytics(), true))
      .catch(() => {
        /* native module missing in this binary */
      });
  }, []);

  useEffect(() => {
    if (isExpoGo() || !user) return;
    const uid = user.uid;
    let active = true;
    let unsubscribe: (() => void) | undefined;
    let unsubOpened: (() => void) | undefined;
    (async () => {
      try {
        const messaging = await import('@react-native-firebase/messaging');
        if (!active) return;
        const m = messaging.getMessaging();
        const role = userDoc?.role;

        const openFromData = (data: Record<string, string> | undefined) => {
          if (!active || !data) return;
          const href = hrefForNotification(role, data);
          setTimeout(() => {
            if (!active) return;
            try {
              globalRouter.push(href);
            } catch {
              /* ignore */
            }
          }, 350);
        };

        unsubOpened = messaging.onNotificationOpenedApp(m, (remoteMessage) => {
          openFromData(remoteMessage.data as Record<string, string> | undefined);
        });
        messaging.getInitialNotification(m)
          .then((remoteMessage) => {
            openFromData(remoteMessage?.data as Record<string, string> | undefined);
          })
          .catch(() => {});

        unsubscribe = messaging.onMessage(m, async (remoteMessage) => {
          if (!active) return;
          const data = (remoteMessage.data ?? {}) as Record<string, string>;
          const newNotif: StoredNotification = {
            id: remoteMessage.messageId || `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
            title: remoteMessage.notification?.title ?? '',
            body: remoteMessage.notification?.body ?? '',
            data,
            receivedAt: new Date().toISOString(),
            read: false,
          };
          try {
            await serializeNotificationUpdate(uid, async () => {
              if (!active) return;
              const storageKey = notificationStorageKey(ASYNC_STORAGE_KEYS.notifications, uid);
              const raw = await AsyncStorage.getItem(storageKey);
              let existing: StoredNotification[] = [];
              try { const parsed = raw ? JSON.parse(raw) : []; existing = Array.isArray(parsed) ? parsed : []; } catch { /* replace a corrupted local queue */ }
              if (!active) return;
              const updated = [newNotif, ...existing.filter(item => item.id !== newNotif.id)].slice(0, MAX_NOTIFICATIONS);
              await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
            });
          } catch { /* The banner still delivers this update if device storage fails. */ }
          if (!active) return;
          emitInAppBanner({
            id: newNotif.id,
            title: newNotif.title || '24 Moments',
            body: newNotif.body || 'New update',
            data,
          });
        });
      } catch {
        // FCM not available in dev
      }
    })();
    return () => {
      active = false;
      unsubscribe?.();
      unsubOpened?.();
    };
  }, [user?.uid, userDoc?.role]);

  if (loading) {
    return <AnimatedSplash />;
  }

  return (
    <View style={{ flex: 1 }}>
      {/* The navigator stays mounted while offline so open screens and
          half-filled forms survive a connection drop; the offline UI sits
          above it until the connection returns. */}
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: COLORS.primary },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(admin)" />
        <Stack.Screen name="(photographer)" />
        <Stack.Screen name="(customer)" />
      </Stack>
      {!online ? (
        <View style={StyleSheet.absoluteFill}>
          <OfflineScreen
            onRetry={() => {
              void refresh();
            }}
            retrying={checking}
          />
        </View>
      ) : null}
      <InAppMessageBanner />
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Outfit_400Regular,
    Outfit_600SemiBold,
    Outfit_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Newsreader_500Medium,
    Newsreader_500Medium_Italic,
    Newsreader_600SemiBold,
  });
  const [fontWaitExpired, setFontWaitExpired] = React.useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setFontWaitExpired(true), 6000);
    return () => clearTimeout(timer);
  }, []);

  if (!fontsLoaded && !fontWaitExpired) {
    return <AnimatedSplash />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        {/* One auth listener, FCM registration and role redirect for the
            whole app; every useAuth() call reads this shared state. */}
        <AuthProvider>
          <RootLayoutInner />
        </AuthProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.accent,
    marginTop: 36,
  },
});
