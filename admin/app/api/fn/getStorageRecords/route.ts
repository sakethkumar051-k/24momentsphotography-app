import { z } from 'zod';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { belongsToDisk, type StorageDisk, type DiskFolder } from '@/lib/disk-storage';

const schema = z.object({ parentId: z.string().regex(/^[A-Za-z0-9_-]{1,256}$/).optional() }).strict();
/** Resolve current disk labels for existing mobile views without exposing the register. */
export const POST = defineFn(async (ctx, input) => {
  if (ctx.role !== 'admin' && !input.parentId) throw new FnError('Choose a job to view its storage.', 400);
  const records = adminDb.collection('storageRecords');
  const snapshot = await (input.parentId ? records.where('parentId', '==', input.parentId) : records).get();
  const folders = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id } as DiskFolder));
  if (ctx.role !== 'admin') {
    const permissions = new Map<string, Promise<boolean>>();
    const canRead = (folder: DiskFolder): Promise<boolean> => {
      const event = !!folder.weddingId && !!folder.weddingEventId;
      const key = event ? `event:${folder.weddingId}:${folder.weddingEventId}` : `booking:${folder.bookingId}`;
      let pending = permissions.get(key);
      if (!pending) {
        pending = (async () => {
          if (!event) {
            if (!folder.bookingId) return false;
            const booking = await adminDb.collection('bookings').doc(folder.bookingId).get();
            return booking.exists && booking.data()?.assignedPhotographerId === ctx.uid;
          }
          const record = await adminDb.collection('weddings').doc(folder.weddingId!).collection('events').doc(folder.weddingEventId!).get();
          if (!record.exists) return false;
          const data = record.data()!;
          return [data.brideSide?.teamLeadId, data.groomSide?.teamLeadId, ...(data.brideSide?.photographerIds ?? []), ...(data.brideSide?.videographerIds ?? []), ...(data.groomSide?.photographerIds ?? []), ...(data.groomSide?.videographerIds ?? []), ...(data.assignedCrewUids ?? [])].includes(ctx.uid);
        })();
        permissions.set(key, pending);
      }
      return pending;
    };
    if ((await Promise.all(folders.map(canRead))).some(allowed => !allowed)) throw new FnError('You are not assigned to this job.', 403);
  }
  const disks = (await adminDb.collection('storageDisks').get()).docs.map(doc => ({ ...doc.data(), id: doc.id } as StorageDisk));
  return { records: folders.map(folder => {
    const disk = disks.find(item => belongsToDisk(folder, item));
    return disk ? { ...folder, diskName: disk.name, driveNumber: disk.driveNumber, physicalLocation: disk.physicalLocation } : folder;
  }) };
}, { schema, requireRole: ['admin', 'team_lead', 'photographer', 'videographer', 'editor'] });
