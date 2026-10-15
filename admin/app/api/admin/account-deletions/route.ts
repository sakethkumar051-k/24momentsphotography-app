import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { finishCustomerAccountDeletion } from '@/lib/account-deletion';
import { FnError } from '@/lib/api-fn';
import { isSameRequestOrigin } from '@/lib/request-origin';

export async function GET() {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const snapshot = await adminDb.collection('accountDeletions').where('status', 'in', ['pending', 'retry']).limit(100).get();
  return NextResponse.json({ requests: snapshot.docs.map(doc => ({
    uid: doc.id, requestedAt: doc.data().requestedAt?.toDate?.().toISOString() ?? null,
  })) });
}

export async function POST(request: NextRequest) {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isSameRequestOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const input = await request.json().catch(() => null);
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(input?.uid ?? '')) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  try {
    await finishCustomerAccountDeletion(input.uid);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof FnError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: 'Cleanup could not finish. Please retry.' }, { status: 503 });
  }
}
