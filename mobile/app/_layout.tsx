import 'react-native-gesture-handler';
import '../lib/firebase';
import React, { useEffect, useRef } from 'react';
import { View, Animated, StyleSheet, Easing } from 'react-native';
import BrandLogo from '../components/branding/BrandLogo';
import { Stack, router as globalRouter } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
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
import { useAuth } from '../hooks/useAuth';
import { isExpoGo } from '../lib/expoRuntime';
import { COLORS, ASYNC_STORAGE_KEYS, MAX_NOTIFICATIONS } from '../constants';
import type { StoredNotification } from '../components/NotificationsList';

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
  const { loading } = useAuth();

  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (!url.includes('payment-success')) return;
      const parsed = Linking.parse(url);
      const qp = parsed.queryParams ?? {};
      const type = typeof qp.type === 'string' ? qp.type : undefined;
      const weddingId =
        typeof qp.weddingId === 'string' ? qp.weddingId : undefined;
      const bookingId =
        typeof qp.bookingId === 'string' ? qp.bookingId : undefined;

      if (
        (type === 'wedding_advance' || type === 'wedding_installment') &&
        weddingId
      ) {
        queryClient.invalidateQueries({ queryKey: ['wedding', weddingId] });
        queryClient.invalidateQueries({ queryKey: ['weddings'] });
        try {
          globalRouter.push(`/(customer)/wedding/${weddingId}`);
        } catch {
          /* ignore */
        }
      } else if (bookingId) {
        queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
        try {
          globalRouter.push(`/(customer)/booking/${bookingId}`);
        } catch {
          /* ignore */
        }
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (isExpoGo()) return;
    let unsubscribe: (() => void) | undefined;
    (async () => {
      try {
        const messaging = await import('@react-native-firebase/messaging');
        unsubscribe = messaging.default().onMessage(async (remoteMessage) => {
          const raw = await AsyncStorage.getItem(ASYNC_STORAGE_KEYS.notifications);
          const existing: StoredNotification[] = raw ? JSON.parse(raw) : [];
          const newNotif: StoredNotification = {
            id: Date.now().toString(),
            title: remoteMessage.notification?.title ?? '',
            body: remoteMessage.notification?.body ?? '',
            data: remoteMessage.data as Record<string, string> | undefined,
            receivedAt: new Date().toISOString(),
            read: false,
          };
          const updated = [newNotif, ...existing].slice(0, MAX_NOTIFICATIONS);
          await AsyncStorage.setItem(ASYNC_STORAGE_KEYS.notifications, JSON.stringify(updated));
        });
      } catch {
        // FCM not available in dev
      }
    })();
    return () => unsubscribe?.();
  }, []);

  if (loading) {
    return <AnimatedSplash />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: COLORS.primary },
        animation: 'fade',
      }}
    >
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(photographer)" />
      <Stack.Screen name="(customer)" />
    </Stack>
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

  if (!fontsLoaded) {
    return <AnimatedSplash />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <RootLayoutInner />
    </QueryClientProvider>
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
