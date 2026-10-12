import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { initializeAuth, getAuth, connectAuthEmulator, type Persistence, type Auth } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import ReactNativeAsyncStorage from '@react-native-async-storage/async-storage';
import { emulatorHost } from './emulator-target';

const { getReactNativePersistence } = require('@firebase/auth') as {
  getReactNativePersistence: (storage: typeof ReactNativeAsyncStorage) => Persistence;
};

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  console.error(
    'Firebase web config is missing. Set EXPO_PUBLIC_FIREBASE_* in mobile/.env (dev) or eas.json (release).',
  );
}

const app: FirebaseApp =
  getApps().length === 0
    ? initializeApp({
        apiKey: firebaseConfig.apiKey || 'missing',
        authDomain: firebaseConfig.authDomain || 'missing',
        projectId: firebaseConfig.projectId || 'missing',
        storageBucket: firebaseConfig.storageBucket,
        messagingSenderId: firebaseConfig.messagingSenderId,
        appId: firebaseConfig.appId || 'missing',
      })
    : getApp();

// initializeAuth must be called exactly once per app. Subsequent imports must
// fall back to getAuth — calling initializeAuth twice throws on Fast Refresh.
function getOrInitAuth(): Auth {
  try {
    return initializeAuth(app, {
      persistence: getReactNativePersistence(ReactNativeAsyncStorage),
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = getOrInitAuth();
export const db = getFirestore(app);
export const storage = getStorage(app);

const localHost = emulatorHost(firebaseConfig.projectId, process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST);
if (localHost) {
  connectAuthEmulator(auth, `http://${localHost}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, localHost, 8080);
  connectStorageEmulator(storage, localHost, 9199);
}
