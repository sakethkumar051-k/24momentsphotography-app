import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { sendPushNotification } from '../notifications/send';

const inputSchema = z.object({
  weddingId: z.string().min(1),
  eventId: z.string().min(1),
  side: z.enum(['bride', 'groom']),
  teamLeadId: z.string().min(1).nullable(),
  photographerIds: z.array(z.string().min(1)).max(10).default([]),
  videographerIds: z.array(z.string().min(1)).max(10).default([]),
});

async function getNames(crew: {uid: string; role: string}[]): Promise<Record<string, string>> {
  if (crew.length === 0) return {};
  const uniq = Array.from(new Set(crew.map(member => member.uid)));
  const snaps = await Promise.all(
    uniq.map((uid) => db.collection('users').doc(uid).get()),
  );
  const profiles = new Map(snaps.map(snap => [snap.id, snap.data()]));
  for (const member of crew) {
    const profile = profiles.get(member.uid);
    if (!profile || profile.isActive === false || (profile.role !== member.role && !(Array.isArray(profile.capabilities) && profile.capabilities.includes(member.role)))) throw new HttpsError('failed-precondition', 'A crew member is unavailable for this role.');
  }
  const map: Record<string, string> = {};
  snaps.forEach((s) => {
    const data = s.data();
    if (data) map[s.id] = data.name ?? 'Team member';
  });
  return map;
}

export const assignTeam = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }
    const callerDoc = await db
      .collection('users')
      .doc(request.auth.uid)
      .get();
    if (callerDoc.data()?.role !== 'admin') {
      throw new HttpsError('permission-denied', 'Admin only');
    }

    let input: z.infer<typeof inputSchema>;
    try {
      input = inputSchema.parse(request.data);
    } catch {
      throw new HttpsError('invalid-argument', 'Invalid input');
    }

    const weddingRef = db.collection('weddings').doc(input.weddingId);
    const eventRef = weddingRef.collection('events').doc(input.eventId);
    const [weddingSnap, eventSnap] = await Promise.all([
      weddingRef.get(),
      eventRef.get(),
    ]);
    if (!weddingSnap.exists) {
      throw new HttpsError('not-found', 'Wedding not found');
    }
    if (!eventSnap.exists) {
      throw new HttpsError('not-found', 'Event not found');
    }
    const wedding = weddingSnap.data()!;
    const event = eventSnap.data()!;

    const allUids = [
      ...(input.teamLeadId ? [input.teamLeadId] : []),
      ...input.photographerIds,
      ...input.videographerIds,
    ];
    const names = await getNames([
      ...(input.teamLeadId ? [{uid: input.teamLeadId, role: 'team_lead'}] : []),
      ...input.photographerIds.map(uid => ({uid, role: 'photographer'})),
      ...input.videographerIds.map(uid => ({uid, role: 'videographer'})),
    ]);

    const sideKey: 'brideSide' | 'groomSide' =
      input.side === 'bride' ? 'brideSide' : 'groomSide';

    const update: Record<string, unknown> = {
      [`${sideKey}.teamLeadId`]: input.teamLeadId,
      [`${sideKey}.teamLeadName`]: input.teamLeadId
        ? names[input.teamLeadId] ?? null
        : null,
      [`${sideKey}.photographerIds`]: input.photographerIds,
      [`${sideKey}.photographerNames`]: input.photographerIds.map(
        (id) => names[id] ?? 'Photographer',
      ),
      [`${sideKey}.videographerIds`]: input.videographerIds,
      [`${sideKey}.videographerNames`]: input.videographerIds.map(
        (id) => names[id] ?? 'Videographer',
      ),
      updatedAt: FieldValue.serverTimestamp(),
    };

    // Upgrade status from scheduled → team_assigned when first team arrives.
    const anyAssigned =
      input.teamLeadId ||
      input.photographerIds.length > 0 ||
      input.videographerIds.length > 0;
    if (event.status === 'scheduled' && anyAssigned) {
      update.status = 'team_assigned';
    }

    await eventRef.update(update);

    // Notify newly-added team members only.
    const oldSide = event[sideKey] ?? {};
    const oldMembers = new Set<string>([
      ...(oldSide.teamLeadId ? [oldSide.teamLeadId] : []),
      ...(oldSide.photographerIds ?? []),
      ...(oldSide.videographerIds ?? []),
    ]);
    const newMembers = new Set<string>(allUids);
    const added = [...newMembers].filter((u) => !oldMembers.has(u));
    const removed = [...oldMembers].filter((u) => !newMembers.has(u));

    const eventLabel = event.eventType ?? 'event';
    const eventDate = event.eventDate?.toDate?.();
    const dateStr = eventDate
      ? eventDate.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : '';
    const coupleLabel =
      wedding.brideName && wedding.groomName
        ? `${wedding.brideName} & ${wedding.groomName}`
        : 'a wedding';

    await Promise.all([
      ...added.map((uid) =>
        sendPushNotification(
          uid,
          'New assignment',
          `${coupleLabel} — ${eventLabel}${dateStr ? ` on ${dateStr}` : ''}`,
          {
            type: 'event_assigned',
            weddingId: input.weddingId,
            eventId: input.eventId,
          },
        ),
      ),
      ...removed.map((uid) =>
        sendPushNotification(
          uid,
          'Assignment updated',
          `You've been unassigned from ${eventLabel}`,
          {
            type: 'event_assigned',
            weddingId: input.weddingId,
            eventId: input.eventId,
          },
        ),
      ),
    ]);

    return { success: true };
  },
);
