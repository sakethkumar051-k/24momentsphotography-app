import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { adminAuth, adminDb } from '@/lib/firebase-admin';

/**
 * Read-only diagnostic. Hit this from the browser while logged in to see
 * what the server sees about your auth state. It returns:
 *   - session cookie present?
 *   - decoded UID + email + custom claims (especially `role`)
 *   - Firestore users/{uid} doc role + isActive
 *   - whether each isAdmin path would pass
 *
 * If the rules side is still rejecting you, this tells you which path is
 * failing so you can fix the right thing.
 */
export async function GET() {
  const cookieStore = cookies();
  const token = cookieStore.get('firebase-token')?.value ?? null;

  if (!token) {
    return NextResponse.json({
      ok: false,
      reason: 'no firebase-token cookie',
    });
  }

  let decoded;
  let decodeMode = 'sessionCookie';
  try {
    decoded = await adminAuth.verifySessionCookie(token, true);
  } catch {
    try {
      decoded = await adminAuth.verifyIdToken(token, true);
      decodeMode = 'idToken';
    } catch (err) {
      return NextResponse.json({
        ok: false,
        reason: 'token failed both session and id verification',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const uid = decoded.uid;
  const email = decoded.email ?? null;
  const claimRole = (decoded as Record<string, unknown>).role ?? null;

  // Re-fetch the live user record + custom claims from Firebase Auth.
  let liveClaims: Record<string, unknown> | null = null;
  try {
    const userRecord = await adminAuth.getUser(uid);
    liveClaims = (userRecord.customClaims as Record<string, unknown>) ?? null;
  } catch {
    // ignore
  }

  // Check the Firestore profile doc.
  const userDocSnap = await adminDb.collection('users').doc(uid).get();
  const userDocExists = userDocSnap.exists;
  const userDoc = userDocSnap.data() ?? null;

  const passesViaClaim = claimRole === 'admin';
  const passesViaLiveClaim = liveClaims?.role === 'admin';
  const passesViaFirestoreDoc =
    userDocExists && (userDoc?.role === 'admin');

  return NextResponse.json({
    ok: passesViaClaim || passesViaLiveClaim || passesViaFirestoreDoc,
    decodeMode,
    uid,
    email,
    tokenClaims: {
      role: claimRole,
    },
    liveClaims,
    firestoreUserDoc: {
      exists: userDocExists,
      role: userDoc?.role ?? null,
      isActive: userDoc?.isActive ?? null,
    },
    rulesIsAdminWillPass: {
      // After the new rules are deployed, isAdmin() prefers the token claim
      // and falls back to the Firestore doc. So either path being true is
      // sufficient.
      viaClaim: passesViaClaim || passesViaLiveClaim,
      viaFirestoreDoc: passesViaFirestoreDoc,
      anyPathWillWork: passesViaClaim || passesViaLiveClaim || passesViaFirestoreDoc,
    },
    hint:
      passesViaClaim || passesViaLiveClaim || passesViaFirestoreDoc
        ? 'You are admin server-side. If reads still fail, the deployed rules are stale — run `firebase deploy --only firestore:rules` and hard-refresh.'
        : 'You are NOT admin server-side. Run `npm run promote-admin <your-email>` from /functions, then sign out + back in.',
  });
}
