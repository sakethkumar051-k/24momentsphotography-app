import { auth, db } from '../lib/firebase';
import { isExpoGo } from '../lib/expoRuntime';
import { useEffect, useState, useCallback, useRef } from 'react';
import { Alert } from 'react-native';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { useRouter, useSegments } from 'expo-router';
import type { UserDocument } from '../types';
import { log } from '@/lib/log';

export interface AuthState {
  user: User | null;
  userDoc: UserDocument | null;
  loading: boolean;
  error: string | null;
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({
    user: null,
    userDoc: null,
    loading: true,
    error: null,
  });

  const router = useRouter();
  const segments = useSegments();
  // Track the latest auth-state change so a stale getDoc resolution can't
  // overwrite newer state.
  const generationRef = useRef(0);
  const fcmUnsubRef = useRef<(() => void) | null>(null);

  const updateFcmToken = useCallback(async (uid: string, token: string) => {
    try {
      await updateDoc(doc(db, 'users', uid), {
        fcmToken: token,
        updatedAt: serverTimestamp(),
      });
    } catch {
      /* ignore */
    }
  }, []);

  const setupFcm = useCallback(
    async (uid: string, isCancelled: () => boolean) => {
      if (isExpoGo()) return;
      try {
        const messaging = await import('@react-native-firebase/messaging');
        const m = messaging.default();
        // Permission required on iOS for FCM to deliver.
        try {
          await m.requestPermission();
        } catch {
          /* ignore */
        }
        const token = await m.getToken();
        // Setup spans several awaits; bail out if the listener was torn down
        // (unmount / auth change) in between, or the just-registered
        // onTokenRefresh handler would leak and keep writing stale tokens.
        if (isCancelled()) return;
        if (token) {
          await updateFcmToken(uid, token);
        }
        if (fcmUnsubRef.current) fcmUnsubRef.current();
        if (isCancelled()) return;
        fcmUnsubRef.current = m.onTokenRefresh((newToken: string) => {
          if (newToken) updateFcmToken(uid, newToken);
        });
      } catch {
        // FCM not available in dev / Expo Go
      }
    },
    [updateFcmToken],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const generation = ++generationRef.current;

      if (!firebaseUser) {
        if (fcmUnsubRef.current) {
          fcmUnsubRef.current();
          fcmUnsubRef.current = null;
        }
        setState({ user: null, userDoc: null, loading: false, error: null });
        return;
      }

      try {
        const userDocRef = doc(db, 'users', firebaseUser.uid);
        const userSnap = await getDoc(userDocRef);

        // The auth state may have changed while we were awaiting Firestore;
        // discard stale results so we never paint old data over new state.
        if (generation !== generationRef.current) return;

        if (!userSnap.exists()) {
          await signOut(auth);
          setState({
            user: null,
            userDoc: null,
            loading: false,
            error: 'Account not found. Please contact support.',
          });
          return;
        }

        const userData = userSnap.data() as UserDocument;

        if (!userData.isActive) {
          await signOut(auth);
          setState({
            user: null,
            userDoc: null,
            loading: false,
            error:
              'Your account has been deactivated. Please contact the studio.',
          });
          return;
        }

        if (userData.role === 'admin') {
          await signOut(auth);
          Alert.alert(
            'Access Denied',
            'Admin accounts cannot sign in on the mobile app. Please use the admin dashboard.',
          );
          setState({
            user: null,
            userDoc: null,
            loading: false,
            error: 'Admin accounts are not supported on mobile.',
          });
          return;
        }

        setState({
          user: firebaseUser,
          userDoc: userData,
          loading: false,
          error: null,
        });

        setupFcm(firebaseUser.uid, () => generation !== generationRef.current);
      } catch (err) {
        if (generation !== generationRef.current) return;
        log.warn('useAuth load error', err);
        setState({
          user: null,
          userDoc: null,
          loading: false,
          error: 'Failed to load account data.',
        });
      }
    });

    return () => {
      generationRef.current++;
      if (fcmUnsubRef.current) {
        fcmUnsubRef.current();
        fcmUnsubRef.current = null;
      }
      unsubscribe();
    };
  }, [setupFcm]);

  useEffect(() => {
    if (state.loading) return;

    const inAuthGroup = segments[0] === '(auth)';
    const inPhotographerGroup = segments[0] === '(photographer)';
    const inCustomerGroup = segments[0] === '(customer)';

    if (!state.user && !inAuthGroup) {
      router.replace('/(auth)/login');
      return;
    }

    if (state.user && state.userDoc) {
      const teamRoles = ['photographer', 'videographer', 'team_lead', 'editor'];
      if (
        teamRoles.includes(state.userDoc.role) &&
        !inPhotographerGroup
      ) {
        router.replace('/(photographer)');
      } else if (state.userDoc.role === 'customer' && !inCustomerGroup) {
        router.replace('/(customer)');
      }
    }
  }, [state.user, state.userDoc, state.loading, segments, router]);

  return state;
}
