import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { deliverStoredNotifications, type StoredNotification } from '@/lib/transaction-notifications';
import { isSameRequestOrigin } from '@/lib/request-origin';

export async function GET() {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const pending = await adminDb.collection('notifications').where('pushStatus', '==', 'pending').limit(100).get();
  return NextResponse.json({ pending: pending.size, morePossible: pending.size === 100 });
}

export async function POST(request: NextRequest) {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isSameRequestOrigin(request)) return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  const pending = await adminDb.collection('notifications').where('pushStatus', '==', 'pending').limit(30).get();
  const events = pending.docs.map(doc => ({ id: doc.id, ...doc.data() } as StoredNotification));
  const sent = await deliverStoredNotifications(events);
  return NextResponse.json({ attempted: events.length, sent });
}
