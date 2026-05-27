import { cookies } from 'next/headers';
import { adminAuth, adminDb } from './firebase-admin';

export interface AdminSession {
  uid: string;
  email: string;
}

export async function verifyAdmin(): Promise<AdminSession | null> {
  try {
    const cookieStore = cookies();
    const token = cookieStore.get('firebase-token')?.value;
    if (!token) return null;

    let decoded;
    try {
      decoded = await adminAuth.verifySessionCookie(token, true);
    } catch {
      decoded = await adminAuth.verifyIdToken(token, true);
    }

    if (decoded.role === 'admin') {
      return { uid: decoded.uid, email: decoded.email ?? '' };
    }

    const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
    if (userDoc.data()?.role !== 'admin') return null;

    return { uid: decoded.uid, email: decoded.email ?? '' };
  } catch {
    return null;
  }
}
