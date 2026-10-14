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
  const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
  // The current profile takes precedence over a stale custom claim. A claim
  // remains a fallback only for legacy Auth-only admin accounts.
  if (userDoc.exists) {
    if (userDoc.data()?.role !== 'admin' || userDoc.data()?.isActive === false) {
      return null;
    }
  } else if (decoded.role !== 'admin') {
    return null;
  }
  return { uid: decoded.uid, email: decoded.email ?? '' };
}

export async function verifyAdmin(): Promise<AdminSession | null> {
  try {
    const authHeader = (await headers()).get('authorization');
    if (authHeader?.toLowerCase().startsWith('bearer ')) {
      const idToken = authHeader.slice(7).trim();
      if (idToken) {
        const decoded = await adminAuth.verifyIdToken(idToken, true);
        return sessionFromDecoded(decoded);
      }
    }

    const token = (await cookies()).get('firebase-token')?.value;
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
