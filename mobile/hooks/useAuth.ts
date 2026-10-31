import { useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, updateDoc, serverTimestamp } from 'firebase/firestore';
import { useRouter, useSegments } from 'expo-router';
import type { UserDocument } from '../types';
import { log } from '@/lib/log';
import { auth, db } from '../lib/firebase';
import { isExpoGo } from '../lib/expoRuntime';
import { signOutAndClearPush } from '../lib/session';
import { isCustomerRegistrationPending } from '../lib/registration-state';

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
  const fcmUidRef = useRef<string | null>(null);
  const userUnsubRef = useRef<(() => void) | null>(null);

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
        const m = messaging.getMessaging();
        // Permission required on iOS for FCM to deliver.
        try {
          await messaging.requestPermission(m);
        } catch {
          /* ignore */
        }
        const token = await messaging.getToken(m);
        // Setup spans several awaits; bail out if the listener was torn down
        // (unmount / auth change) in between, or the just-registered
        // onTokenRefresh handler would leak and keep writing stale tokens.
        if (isCancelled()) return;
        if (token) {
          await updateFcmToken(uid, token);
        }
        if (fcmUnsubRef.current) fcmUnsubRef.current();
        if (isCancelled()) return;
        fcmUnsubRef.current = messaging.onTokenRefresh(m, (newToken: string) => {
          if (newToken) updateFcmToken(uid, newToken);
        });
      } catch {
        // FCM not available in dev / Expo Go
      }
    },
    [updateFcmToken],
  );

  useEffect(() => {
    const failSafe = setTimeout(() => {
      setState((prev) =>
        prev.loading
          ? { ...prev, loading: false, error: prev.error }
          : prev,
      );
    }, 10000);

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      const generation = ++generationRef.current;
      if (userUnsubRef.current) {
        userUnsubRef.current();
        userUnsubRef.current = null;
      }

      if (fcmUnsubRef.current) {
        fcmUnsubRef.current();
        fcmUnsubRef.current = null;
      }
      fcmUidRef.current = null;

      if (!firebaseUser) {
        setState({ user: null, userDoc: null, loading: false, error: null });
        return;
      }

      // Hide the previous account while the new account's role is resolved.
      setState({ user: firebaseUser, userDoc: null, loading: true, error: null });
      userUnsubRef.current = onSnapshot(
        doc(db, 'users', firebaseUser.uid),
        (userSnap) => {
          if (generation !== generationRef.current) return;

          if (!userSnap.exists()) {
            if (isCustomerRegistrationPending(firebaseUser.email)) return;
            void signOutAndClearPush();
            setState({
              user: null,
              userDoc: null,
              loading: false,
              error: 'Account not found. Please contact support.',
            });
            return;
          }

          const userData = {
            ...(userSnap.data() as UserDocument),
            uid: firebaseUser.uid,
          };

          if (userData.isActive === false) {
            void signOutAndClearPush();
            setState({
              user: null,
              userDoc: null,
              loading: false,
              error:
                'Your account has been deactivated. Please contact the studio.',
            });
            return;
          }

          setState({
            user: firebaseUser,
            userDoc: userData,
            loading: false,
            error: null,
          });

          // Token registration is per-login, not per profile field change.
          if (fcmUidRef.current !== firebaseUser.uid) {
            fcmUidRef.current = firebaseUser.uid;
            setupFcm(firebaseUser.uid, () => generation !== generationRef.current);
          }
        },
        (err) => {
          if (generation !== generationRef.current) return;
          log.warn('useAuth load error', err);
          setState({
            user: null,
            userDoc: null,
            loading: false,
            error: 'Failed to load account data.',
          });
        },
      );
    });

    return () => {
      clearTimeout(failSafe);
      generationRef.current++;
      if (userUnsubRef.current) {
        userUnsubRef.current();
        userUnsubRef.current = null;
      }
      if (fcmUnsubRef.current) {
        fcmUnsubRef.current();
        fcmUnsubRef.current = null;
      }
      fcmUidRef.current = null;
      unsubscribe();
    };
  }, [setupFcm]);

  useEffect(() => {
    if (state.loading) return;

    const inAuthGroup = segments[0] === '(auth)';
    const inPhotographerGroup = segments[0] === '(photographer)';
    const inCustomerGroup = segments[0] === '(customer)';
    const inAdminGroup = segments[0] === '(admin)';

    if (!state.user && !inAuthGroup) {
      router.replace('/(auth)/login');
      return;
    }

    if (state.user && state.userDoc) {
      const role = state.userDoc.role;
      const teamRoles = ['photographer', 'videographer', 'team_lead', 'editor'];
      if (role === 'admin' && !inAdminGroup) {
        router.replace('/(admin)');
      } else if (teamRoles.includes(role) && !inPhotographerGroup) {
        router.replace('/(photographer)');
      } else if (role === 'customer' && !inCustomerGroup) {
        router.replace('/(customer)');
      }
    }
  }, [state.user, state.userDoc, state.loading, segments, router]);

  return state;
}
