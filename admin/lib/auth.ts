import { cookies, headers } from 'next/headers';
import { adminAuth, adminDb } from './firebase-admin';

export interface AdminSession {
  uid: string;
  email: string;
}

async function sessionFromDecoded(decoded: {
  uid: string;
  email?: string;
  role?: unknown;
}): Promise<AdminSession | null> {
  if (decoded.role === 'admin') {
    return { uid: decoded.uid, email: decoded.email ?? '' };
  }
  const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
  if (userDoc.data()?.role !== 'admin') return null;
  return { uid: decoded.uid, email: decoded.email ?? '' };
}

export async function verifyAdmin(): Promise<AdminSession | null> {
  try {
    const authHeader = headers().get('authorization');
    if (authHeader?.toLowerCase().startsWith('bearer ')) {
      const idToken = authHeader.slice(7).trim();
      if (idToken) {
        const decoded = await adminAuth.verifyIdToken(idToken, true);
        return sessionFromDecoded(decoded);
      }
    }

    const token = cookies().get('firebase-token')?.value;
    if (!token) return null;

    let decoded;
    try {
      decoded = await adminAuth.verifySessionCookie(token, true);
    } catch {
      decoded = await adminAuth.verifyIdToken(token, true);
    }

    return sessionFromDecoded(decoded);
  } catch {
    return null;
  }
}
