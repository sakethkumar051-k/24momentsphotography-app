import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';

/** Studio-only edits that have no other home: what the couple bought, and private notes. */
const Schema = z.object({
  weddingId: z.string().min(1).max(128),
  deliverables: z.object({
    photos: z.boolean(),
    videos: z.boolean(),
    album: z.boolean(),
    droneShots: z.boolean(),
    cinematicFilm: z.boolean(),
  }).partial().strict().optional(),
  adminNotes: z.string().max(4000).optional(),
}).strict();

export const POST = defineFn(async (_ctx, input) => {
  const ref = adminDb.collection('weddings').doc(input.weddingId);
  const snap = await ref.get();
  if (!snap.exists) throw new FnError('Wedding not found', 404);
  const update: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  for (const [key, value] of Object.entries(input.deliverables ?? {})) update[`deliverables.${key}`] = value;
  if (input.adminNotes !== undefined) update.adminNotes = input.adminNotes.trim();
  await ref.update(update);
  return { success: true };
}, { schema: Schema, requireRole: 'admin' });
