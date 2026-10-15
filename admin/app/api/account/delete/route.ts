import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { deleteCustomerAccount } from '@/lib/account-deletion';
import { FnError } from '@/lib/api-fn';
import { isSameRequestOrigin } from '@/lib/request-origin';

export async function POST(request: NextRequest) {
  if (!isSameRequestOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (body?.confirmation !== 'DELETE') return NextResponse.json({ error: 'Confirm account deletion' }, { status: 400 });
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: 'Sign in again to delete your account' }, { status: 401 });
  let uid: string;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const age = Date.now() / 1000 - decoded.auth_time;
    if (!Number.isFinite(age) || age < -60 || age > 300) {
      return NextResponse.json({ error: 'For security, sign in again before deleting your account' }, { status: 401 });
    }
    uid = decoded.uid;
    try {
      await adminAuth.verifyIdToken(token, true);
    } catch (error) {
      // A recently signed token can finish its own already-requested cleanup
      // after Auth deletion. Revoked/disabled existing accounts cannot bypass
      // revocation, and an absent request grants no access.
      if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
      const pending = await adminDb.collection('accountDeletions').doc(uid).get();
      if (!pending.exists || pending.data()?.requestedByUid !== uid) throw error;
    }
  } catch {
    return NextResponse.json({ error: 'Sign in again to delete your account' }, { status: 401 });
  }
  try {
    await deleteCustomerAccount(uid);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof FnError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Account deletion needs retry', uid);
    return NextResponse.json({ error: 'Deletion did not finish. Retry below. The studio can also finish the recorded request.' }, { status: 503 });
  }
}
