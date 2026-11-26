import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { isSameRequestOrigin } from '@/lib/request-origin';
import { humanize } from '@/lib/labels';
import { diskSchema, folderSchema, diskLabel, assertDiskFits, assertFolderFits, belongsToDisk, type StorageDisk, type DiskFolder, type StorageTarget } from '@/lib/disk-storage';

export const dynamic = 'force-dynamic';
class StorageError extends Error { constructor(message: string, public status = 409) { super(message); } }

export async function GET() {
  if (!await verifyAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const [disks, records, bookings, weddings] = await Promise.all([
      adminDb.collection('storageDisks').get(), adminDb.collection('storageRecords').get(),
      adminDb.collection('bookings').get(), adminDb.collection('weddings').get(),
    ]);
    // Owner-facing labels: name, type and date — never raw document IDs.
    const day = (value: unknown) => { const date = value && typeof (value as { toDate?: unknown }).toDate === 'function' ? (value as { toDate: () => Date }).toDate() : null; return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : null; };
    const label = (...parts: unknown[]) => parts.filter(Boolean).join(' · ');
    const targets: StorageTarget[] = bookings.docs.map(doc => ({ key: `booking:${doc.id}`, parentType: 'booking', bookingId: doc.id, label: label(doc.data().customerName || 'Customer', doc.data().serviceType ? humanize(doc.data().serviceType) : 'Booking', day(doc.data().eventDate)) }));
    const eventGroups = await Promise.all(weddings.docs.map(async wedding => {
      const events = await adminDb.collection('weddings').doc(wedding.id).collection('events').get();
      return events.docs.map(event => ({ key: `weddingEvent:${wedding.id}:${event.id}`, parentType: 'weddingEvent' as const, weddingId: wedding.id, weddingEventId: event.id, label: label(wedding.data().customerName || wedding.data().coupleName || wedding.data().brideName || 'Wedding', event.data().customLabel || (event.data().eventType ? humanize(event.data().eventType) : 'Function'), day(event.data().eventDate)) }));
    }));
    return NextResponse.json({ disks: disks.docs.map(d => ({ ...d.data(), id: d.id })), records: records.docs.map(d => ({ ...d.data(), id: d.id })), targets: [...targets, ...eventGroups.flat()] }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'Could not load disk storage. Please retry.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const admin = await verifyAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isSameRequestOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || !['disk', 'folder'].includes(body.kind)) return NextResponse.json({ error: 'Choose a disk or folder.' }, { status: 400 });
  const parsed = body.kind === 'disk' ? diskSchema.safeParse(body.data) : folderSchema.safeParse(body.data);
  if (!parsed.success || !parsed.data.id) return NextResponse.json({ error: parsed.success ? 'Record ID is required.' : parsed.error.issues[0]?.message || 'Check the storage details.' }, { status: 400 });
  const id = parsed.data.id;
  try {
    await adminDb.runTransaction(async tx => {
      // Every disk/folder mutation reads and updates this same document. Concurrent
      // changes retry against fresh usage, including moves and disk renames.
      const lock = adminDb.collection('storageRegistry').doc('state');
      await tx.get(lock);
      const disksSnapshot = await tx.get(adminDb.collection('storageDisks'));
      const recordsSnapshot = await tx.get(adminDb.collection('storageRecords'));
      const disks = disksSnapshot.docs.map(d => ({ ...d.data(), id: d.id } as StorageDisk));
      const records = recordsSnapshot.docs.map(d => ({ ...d.data(), id: d.id } as DiskFolder));
      const timestamp = FieldValue.serverTimestamp();
      if (body.kind === 'disk') {
        const input = diskSchema.parse(body.data);
        const previous = disks.find(d => d.id === id);
        const legacyLabels = Array.from(new Set([...(previous?.legacyLabels ?? []), ...(previous ? [diskLabel(previous.name, previous.driveNumber)] : []), diskLabel(input.name, input.driveNumber)]));
        if (disks.some(d => d.id !== id && [diskLabel(d.name, d.driveNumber), ...(d.legacyLabels ?? [])].some(label => legacyLabels.includes(label)))) throw new StorageError('A disk with this name and drive number already exists.');
        const disk = { ...input, id, legacyLabels };
        assertDiskFits(disk, records);
        tx.set(adminDb.collection('storageDisks').doc(id), { ...disk, updatedAt: timestamp, ...(!previous ? { createdAt: timestamp, createdByAdminId: admin.uid } : {}) }, { merge: true });
      } else {
        const input = folderSchema.parse(body.data);
        const disk = disks.find(d => d.id === input.diskId);
        if (!disk) throw new StorageError('Choose an existing registered disk.', 404);
        const previous = records.find(r => r.id === id);
        if (disk.archived && (!previous || !belongsToDisk(previous, disk))) throw new StorageError('Restore this disk before adding or moving folders onto it.');
        if (input.parentType === 'booking') {
          if (!(await tx.get(adminDb.collection('bookings').doc(input.bookingId!))).exists) throw new StorageError('Booking no longer exists. Choose another project.', 404);
        } else {
          const wedding = adminDb.collection('weddings').doc(input.weddingId!);
          if (!(await tx.get(wedding)).exists || !(await tx.get(wedding.collection('events').doc(input.weddingEventId!))).exists) throw new StorageError('Wedding or function no longer exists. Choose another project.', 404);
        }
        assertFolderFits({ ...input, id }, disk, records);
        const payload = { ...input, id, diskName: disk.name, driveNumber: disk.driveNumber, physicalLocation: disk.physicalLocation, bookingId: input.parentType === 'booking' ? input.bookingId : null, weddingId: input.parentType === 'weddingEvent' ? input.weddingId : null, weddingEventId: input.parentType === 'weddingEvent' ? input.weddingEventId : null, parentId: input.parentType === 'booking' ? input.bookingId : `${input.weddingId}__${input.weddingEventId}`, updatedAt: timestamp, ...(!previous ? { createdAt: timestamp, createdByAdminId: admin.uid } : {}) };
        tx.set(adminDb.collection('storageRecords').doc(id), payload, { merge: true });
      }
      tx.set(lock, { updatedAt: timestamp });
    });
    return NextResponse.json({ success: true, id });
  } catch (error) {
    const status = error instanceof StorageError ? error.status : error instanceof Error && /capacity|already exists|free space/i.test(error.message) ? 409 : 500;
    return NextResponse.json({ error: status === 500 ? 'Could not save storage. Your draft is preserved; please retry.' : (error as Error).message }, { status });
  }
}
