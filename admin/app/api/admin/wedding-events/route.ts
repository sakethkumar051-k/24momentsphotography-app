import { NextRequest, NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { z } from 'zod';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';

const Id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const Schema = z.object({
  weddingId: Id, eventId: Id, create: z.boolean().default(false),
  eventType: z.enum(['engagement', 'pre_wedding_shoot', 'haldi', 'mehendi', 'sangeet', 'wedding', 'reception', 'post_wedding_shoot', 'other']),
  customLabel: z.string().trim().max(120).default(''),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const date = new Date(value + 'T12:00:00+05:30');
    return !Number.isNaN(date.getTime()) && date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === value;
  }, 'Choose a valid date'),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  location: z.string().trim().min(1).max(600), notes: z.string().trim().max(4000).default(''),
}).strict();

export async function GET(request: NextRequest) {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Please sign in as a studio admin.' }, { status: 401 });
  const parsed = Id.safeParse(request.nextUrl.searchParams.get('weddingId'));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid wedding.' }, { status: 400 });
  const wedding = adminDb.collection('weddings').doc(parsed.data);
  if (!(await wedding.get()).exists) return NextResponse.json({ error: 'Wedding not found.' }, { status: 404 });
  const snapshot = await wedding.collection('events').orderBy('eventDate', 'asc').get();
  return NextResponse.json({ events: snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id })) }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: NextRequest) {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Please sign in as a studio admin.' }, { status: 401 });
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Check the function name, date, time, and venue.', issues: parsed.error.issues }, { status: 400 });
  const input = parsed.data;
  try {
    const wedding = adminDb.collection('weddings').doc(input.weddingId);
    const event = wedding.collection('events').doc(input.eventId);
    const status = await adminDb.runTransaction(async transaction => {
      const parent = await transaction.get(wedding);
      if (!parent.exists) return 404;
      const existing = await transaction.get(event);
      if (!existing.exists && !input.create) return 404;
      const details = parent.data()!;
      const payload = {
        eventType: input.eventType, customLabel: input.customLabel || null,
        eventDate: Timestamp.fromDate(new Date(input.date + 'T12:00:00+05:30')),
        startTime: input.startTime, endTime: input.endTime, location: input.location, notes: input.notes,
        brideName: details.brideName ?? null, groomName: details.groomName ?? null,
        customerName: details.customerName ?? null, customerPhone: details.customerPhone ?? null,
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (existing.exists) transaction.update(event, payload);
      else {
        const side = { teamLeadId: null, teamLeadName: null, photographerIds: [], photographerNames: [], videographerIds: [], videographerNames: [] };
        transaction.create(event, { ...payload, weddingId: input.weddingId, status: 'scheduled', locationCoords: null,
          brideSide: side, groomSide: { ...side }, quotedPrice: null, photosDelivered: false, videosDelivered: false,
          createdAt: FieldValue.serverTimestamp() });
      }
      return 200;
    });
    return status === 404 ? NextResponse.json({ error: 'Wedding or function not found. Refresh and try again.' }, { status }) : NextResponse.json({ id: event.id });
  } catch {
    return NextResponse.json({ error: 'Could not save the function. Please try again.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Please sign in as a studio admin.' }, { status: 401 });
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const parsed = z.object({ weddingId: Id, eventId: Id }).safeParse({ weddingId: request.nextUrl.searchParams.get('weddingId'), eventId: request.nextUrl.searchParams.get('eventId') });
  if (!parsed.success) return NextResponse.json({ error: 'Invalid function.' }, { status: 400 });
  try {
    await adminDb.collection('weddings').doc(parsed.data.weddingId).collection('events').doc(parsed.data.eventId).delete();
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Could not delete the function. Please try again.' }, { status: 500 });
  }
}
