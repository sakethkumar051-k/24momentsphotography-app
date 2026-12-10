import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { deleteJob } from '@/lib/admin-delete';
import { isSameRequestOrigin } from '@/lib/request-origin';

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

export async function DELETE(request: NextRequest) {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Please sign in as a studio admin.' }, { status: 401 });
  if (!isSameRequestOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const parsed = z.object({ weddingId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid wedding.' }, { status: 400 });
  try {
    if (!await deleteJob('wedding', parsed.data.weddingId)) return NextResponse.json({ error: 'Wedding not found. It may already be deleted.' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('wedding delete failed', error);
    return NextResponse.json({ error: 'Could not delete the wedding. Please try again.' }, { status: 500 });
  }
}
