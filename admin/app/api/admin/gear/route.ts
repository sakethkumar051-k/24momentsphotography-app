import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin } from '@/lib/auth';
import { loadGear } from '@/lib/admin-list-data';
import { adminDb } from '@/lib/firebase-admin';
import { FnError } from '@/lib/api-fn';
import { isSameRequestOrigin } from '@/lib/request-origin';

export const dynamic = 'force-dynamic';

export async function GET() {
  const admin = await verifyAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const data = await loadGear();
  return NextResponse.json(data);
}

const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const requestId = z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/);
const text = z.string().trim().max(2000).default('');
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('createAsset'), requestId, name: z.string().trim().min(1).max(120),
    kind: z.enum(['camera', 'lens', 'drone', 'light', 'audio', 'tripod', 'disk', 'other']),
    serialNumber: z.string().trim().max(120).default(''), notes: text }),
  z.object({ action: z.literal('checkout'), requestId, assetId: id, parentType: z.enum(['booking', 'weddingEvent']),
    bookingId: id.optional(), weddingId: id.optional(), eventId: id.optional(), conditionOut: text, notes: text }),
  z.object({ action: z.literal('return'), requestId, checkoutId: id, status: z.enum(['returned', 'missing', 'damaged']), conditionIn: text }),
]);

/** One transaction owns the inventory state, checkout ledger and retry receipt. */
export async function POST(request: NextRequest) {
  const admin = await verifyAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  // Mobile bearer authentication does not rely on ambient browser cookies.
  if (!request.headers.get('authorization')?.toLowerCase().startsWith('bearer ') && !isSameRequestOrigin(request)) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid equipment details' }, { status: 400 });
  const input = parsed.data;
  const receiptRef = adminDb.collection('gearRequests').doc(input.requestId);
  const fingerprint = JSON.stringify({ uid: admin.uid, ...input });
  try {
    const result = await adminDb.runTransaction(async tx => {
      const prior = await tx.get(receiptRef);
      if (prior.exists) {
        if (prior.data()?.fingerprint !== fingerprint) throw new FnError('This equipment request reference was used for different details', 409);
        return { ...prior.data()!.result, alreadyApplied: true };
      }
      const now = FieldValue.serverTimestamp();
      if (input.action === 'createAsset') {
        const assetRef = adminDb.collection('gearAssets').doc(`asset_${input.requestId}`);
        const existing = await tx.get(assetRef);
        if (existing.exists) throw new FnError('Equipment with this reference already exists', 409);
        const result = { success: true, assetId: assetRef.id, alreadyApplied: false };
        tx.create(assetRef, { name: input.name, kind: input.kind, serialNumber: input.serialNumber || null,
          notes: input.notes || null, status: 'in_studio', activeCheckoutId: null,
          createdByAdminId: admin.uid, createdAt: now, updatedAt: now });
        tx.create(receiptRef, { fingerprint, result, createdAt: now });
        return result;
      }
      if (input.action === 'checkout') {
        const assetRef = adminDb.collection('gearAssets').doc(input.assetId);
        const asset = await tx.get(assetRef);
        if (!asset.exists) throw new FnError('Equipment not found', 404);
        if (asset.data()?.status && asset.data()?.status !== 'in_studio') throw new FnError('This equipment is unavailable. Refresh its current checkout or maintenance status.', 409);
        const open = await tx.get(adminDb.collection('gearCheckouts').where('assetId', '==', input.assetId));
        if (open.docs.some(doc => ['out', 'missing'].includes(doc.data().status))) throw new FnError('This equipment already has an open checkout. Resolve it before issuing it again.', 409);
        if (input.parentType === 'booking' ? !input.bookingId : !input.weddingId || !input.eventId) throw new FnError('Choose a booking or wedding function');
        const parentRef = adminDb.collection(input.parentType === 'booking' ? 'bookings' : 'weddings').doc(input.parentType === 'booking' ? input.bookingId! : input.weddingId!);
        const parent = await tx.get(parentRef);
        if (!parent.exists) throw new FnError('Linked job not found', 404);
        if (['cancelled', 'declined'].includes(parent.data()?.status)) throw new FnError('This job is cancelled or declined', 409);
        if (input.parentType === 'weddingEvent' && !(await tx.get(parentRef.collection('events').doc(input.eventId!))).exists) throw new FnError('Wedding function not found', 404);
        const profile = await tx.get(adminDb.collection('users').doc(admin.uid));
        const checkoutRef = adminDb.collection('gearCheckouts').doc(`checkout_${input.requestId}`);
        const result = { success: true, assetId: assetRef.id, checkoutId: checkoutRef.id, alreadyApplied: false };
        tx.create(checkoutRef, { assetId: assetRef.id, assetName: asset.data()?.name || 'Equipment', assetKind: asset.data()?.kind || 'other',
          parentType: input.parentType, parentId: input.parentType === 'booking' ? input.bookingId! : `${input.weddingId}__${input.eventId}`,
          bookingId: input.parentType === 'booking' ? input.bookingId! : null, weddingId: input.parentType === 'weddingEvent' ? input.weddingId! : null,
          weddingEventId: input.parentType === 'weddingEvent' ? input.eventId! : null,
          checkedOutByUid: admin.uid, checkedOutByName: profile.data()?.name || 'Studio admin', checkedOutAt: now,
          returnedAt: null, returnedByUid: null, conditionOut: input.conditionOut || input.notes || null,
          conditionIn: null, notes: input.notes || null, status: 'out' });
        tx.update(assetRef, { status: 'checked_out', activeCheckoutId: checkoutRef.id, updatedAt: now });
        tx.create(receiptRef, { fingerprint, result, createdAt: now });
        return result;
      }
      const checkoutRef = adminDb.collection('gearCheckouts').doc(input.checkoutId);
      const checkout = await tx.get(checkoutRef);
      if (!checkout.exists) throw new FnError('Checkout not found', 404);
      const row = checkout.data()!;
      if (typeof row.assetId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(row.assetId)) throw new FnError('Checkout has no valid equipment reference', 409);
      const assetRef = adminDb.collection('gearAssets').doc(row.assetId);
      const asset = await tx.get(assetRef);
      if (!asset.exists) throw new FnError('Equipment not found', 404);
      const open = await tx.get(adminDb.collection('gearCheckouts').where('assetId', '==', row.assetId));
      const active = open.docs.filter(doc => doc.id !== checkoutRef.id && ['out', 'missing'].includes(doc.data().status));
      const settled = !['out', 'missing'].includes(row.status);
      if (settled && row.status !== input.status) throw new FnError('This checkout was already returned with a different condition', 409);
      const result = { success: true, assetId: assetRef.id, checkoutId: checkoutRef.id, alreadyApplied: settled };
      if (!settled) {
        tx.update(checkoutRef, { status: input.status, conditionIn: input.conditionIn || null, returnedAt: input.status === 'missing' ? null : now, returnedByUid: admin.uid });
        const unavailable = input.status === 'missing' || active.length > 0;
        tx.update(assetRef, { status: unavailable ? 'checked_out' : input.status === 'damaged' ? 'maintenance' : 'in_studio',
          activeCheckoutId: input.status === 'missing' ? checkoutRef.id : active[0]?.id ?? null, updatedAt: now });
      }
      tx.create(receiptRef, { fingerprint, result, createdAt: now });
      return result;
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof FnError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Equipment transaction failed', error);
    return NextResponse.json({ error: 'Equipment could not be saved. Retry with the same request reference.' }, { status: 500 });
  }
}
