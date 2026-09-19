import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';

const SESSION_MAX_AGE_MS = 60 * 60 * 24 * 7 * 1000;

export async function POST(request: NextRequest) {
  const { idToken } = await request.json().catch(() => ({ idToken: null }));
  if (!idToken || typeof idToken !== 'string') {
    return NextResponse.json({ error: 'Missing ID token' }, { status: 400 });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken, true);
    const role =
      decoded.role ??
      (await adminDb.collection('users').doc(decoded.uid).get()).data()?.role;
    if (role !== 'admin') {
      return NextResponse.json(
        { error: 'Admin privileges required' },
        { status: 403 },
      );
    }

    const sessionCookie = await adminAuth.createSessionCookie(idToken, {
      expiresIn: SESSION_MAX_AGE_MS,
    });

    const response = NextResponse.json({ success: true, uid: decoded.uid });
    response.cookies.set('firebase-token', sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_MS / 1000,
    });
    return response;
  } catch (err) {
    console.error('session create error:', err);
    const message = err instanceof Error ? err.message : '';
    if (message.includes('Missing Firebase Admin env')) {
      return NextResponse.json(
        { error: 'Server is missing Firebase Admin keys. Add FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in Vercel, then redeploy.' },
        { status: 500 },
      );
    }
    if (message.includes('project id mismatch')) {
      return NextResponse.json(
        { error: 'Firebase client and admin project IDs do not match in Vercel env.' },
        { status: 500 },
      );
    }
    return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
  }
}
