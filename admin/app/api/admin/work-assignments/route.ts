import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/serialize-firestore';

export const dynamic = 'force-dynamic';
const Id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const Query = z.discriminatedUnion('parentType', [
  z.object({ parentType: z.literal('booking'), bookingId: Id }),
  z.object({ parentType: z.literal('weddingEvent'), weddingId: Id, eventId: Id }),
]);

export async function GET(request: NextRequest) {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Please sign in as a studio admin.' }, { status: 401 });
  const search = request.nextUrl.searchParams;
  const parsed = Query.safeParse(Object.fromEntries(search.entries()));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid booking or function.' }, { status: 400 });
  const target = parsed.data;
  const parentId = target.parentType === 'booking' ? target.bookingId : `${target.weddingId}__${target.eventId}`;
  try {
    const snap = await adminDb.collection('workAssignments').where('parentId', '==', parentId).get();
    return NextResponse.json({ assignments: snap.docs
      .filter(doc => doc.data().parentType === target.parentType)
      .map(doc => ({ id: doc.id, ...serializeFirestoreData(doc.data()) })) }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'Could not load assignments. Try again.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Please sign in as a studio admin.' }, { status: 401 });
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const parsed = z.object({ assignmentId: Id }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid assignment.' }, { status: 400 });
  const ref = adminDb.collection('workAssignments').doc(parsed.data.assignmentId);
  try {
    if (!(await ref.get()).exists) return NextResponse.json({ error: 'Assignment not found.' }, { status: 404 });
    await ref.delete();
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Could not delete assignment. Try again.' }, { status: 500 });
  }
}
