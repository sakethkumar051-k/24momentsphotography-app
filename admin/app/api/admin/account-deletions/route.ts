import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { finishCustomerAccountDeletion } from '@/lib/account-deletion';
import { FnError } from '@/lib/api-fn';
import { isSameRequestOrigin } from '@/lib/request-origin';

export async function GET() {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const [pending, completed] = await Promise.all([
    adminDb.collection('accountDeletions').where('status', 'in', ['pending', 'retry']).limit(100).get(),
    adminDb.collection('accountDeletions').where('status', '==', 'completed').limit(1000).get(),
  ]);
  const legacy = completed.docs.filter(doc => doc.data().cleanupVersion !== 2);
  return NextResponse.json({ requests: [...pending.docs, ...legacy].slice(0, 100).map(doc => ({
    uid: doc.id, requestedAt: doc.data().requestedAt?.toDate?.().toISOString() ?? null,
    cleanupStage: doc.data().cleanupStage ?? 'personal-data',
  })), morePossible: pending.size === 100 || legacy.length + pending.size > 100 || completed.size === 1000 });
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
