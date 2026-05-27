import { NextResponse } from 'next/server';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const snap = await adminDb
    .collection('weddings')
    .orderBy('createdAt', 'desc')
    .limit(500)
    .get();

  const weddings = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return NextResponse.json({ weddings });
}
