import { signOut } from 'firebase/auth';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';

/** Drop this device's FCM token from the user doc so pushes stop after logout. */
export async function clearPushToken(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      fcmToken: null,
      updatedAt: serverTimestamp(),
    });
  } catch {
    /* still sign out even if the token write fails */
  }
}

export async function signOutAndClearPush(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (uid) await clearPushToken(uid);
  await signOut(auth);
}
