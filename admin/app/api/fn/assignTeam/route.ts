import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { sendPushNotification } from '@/lib/notifications';

const Schema = z.object({
  weddingId: z.string().min(1),
  eventId: z.string().min(1),
  side: z.enum(['bride', 'groom']),
  teamLeadId: z.string().min(1).nullable(),
  photographerIds: z.array(z.string().min(1)).max(10).default([]),
  videographerIds: z.array(z.string().min(1)).max(10).default([]),
});

async function getNames(
  crew: { uid: string; role: 'team_lead' | 'photographer' | 'videographer' }[],
): Promise<Record<string, string>> {
  if (crew.length === 0) return {};
  const uniq = Array.from(new Set(crew.map((member) => member.uid)));
  const snaps = await Promise.all(
    uniq.map((uid) => adminDb.collection('users').doc(uid).get()),
  );
  const profiles = new Map(snaps.map((snap) => [snap.id, snap.data()]));
  for (const member of crew) {
    const profile = profiles.get(member.uid);
    if (!profile || (profile.role !== member.role && !(Array.isArray(profile.capabilities) && profile.capabilities.includes(member.role))) || profile.isActive === false) {
      throw new FnError('A crew member is unavailable for this role. Refresh the team and choose another person.', 409);
    }
  }
  const map: Record<string, string> = {};
  snaps.forEach((s) => {
    const data = s.data();
    if (data) map[s.id] = data.name ?? 'Team member';
  });
  return map;
}

export const POST = defineFn(
  async (_ctx, input) => {
    const ref = adminDb.collection('weddings').doc(input.weddingId);
    const eventRef = ref.collection('events').doc(input.eventId);
    const [weddingSnap, eventSnap] = await Promise.all([
      ref.get(),
      eventRef.get(),
    ]);
    if (!weddingSnap.exists) throw new FnError('Wedding not found', 404);
    if (!eventSnap.exists) throw new FnError('Event not found', 404);
    const wedding = weddingSnap.data()!;
    const event = eventSnap.data()!;

    const photographerIds = input.photographerIds ?? [];
    const videographerIds = input.videographerIds ?? [];

    const allUids = ([] as string[]).concat(
      input.teamLeadId ? [input.teamLeadId] : [],
      photographerIds,
      videographerIds,
    );
    const names = await getNames([
      ...(input.teamLeadId ? [{ uid: input.teamLeadId, role: 'team_lead' as const }] : []),
      ...photographerIds.map((uid) => ({ uid, role: 'photographer' as const })),
      ...videographerIds.map((uid) => ({ uid, role: 'videographer' as const })),
    ]);

    const sideKey: 'brideSide' | 'groomSide' =
      input.side === 'bride' ? 'brideSide' : 'groomSide';

    const update: Record<string, unknown> = {
      [`${sideKey}.teamLeadId`]: input.teamLeadId,
      [`${sideKey}.teamLeadName`]: input.teamLeadId
        ? names[input.teamLeadId] ?? null
        : null,
      [`${sideKey}.photographerIds`]: photographerIds,
      [`${sideKey}.photographerNames`]: photographerIds.map(
        (id) => names[id] ?? 'Photographer',
      ),
      [`${sideKey}.videographerIds`]: videographerIds,
      [`${sideKey}.videographerNames`]: videographerIds.map(
        (id) => names[id] ?? 'Videographer',
      ),
      updatedAt: FieldValue.serverTimestamp(),
    };

    const anyAssigned =
      input.teamLeadId ||
      photographerIds.length > 0 ||
      videographerIds.length > 0;
    const otherSide = event[input.side === 'bride' ? 'groomSide' : 'brideSide'] ?? {};
    const otherAssigned = otherSide.teamLeadId ||
      (otherSide.photographerIds?.length ?? 0) > 0 ||
      (otherSide.videographerIds?.length ?? 0) > 0;
    if (event.status === 'scheduled' || event.status === 'team_assigned') {
      update.status = anyAssigned || otherAssigned ? 'team_assigned' : 'scheduled';
    }

    await eventRef.update(update);

    const oldSide = event[sideKey] ?? {};
    const oldList = ([] as string[]).concat(
      oldSide.teamLeadId ? [oldSide.teamLeadId] : [],
      oldSide.photographerIds ?? [],
      oldSide.videographerIds ?? [],
    );
    const oldMembers = new Set<string>(oldList);
    const newMembers = new Set<string>(allUids);
    const added: string[] = [];
    newMembers.forEach((u) => {
      if (!oldMembers.has(u)) added.push(u);
    });
    const removed: string[] = [];
    oldMembers.forEach((u) => {
      if (!newMembers.has(u)) removed.push(u);
    });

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
  { schema: Schema, requireRole: 'admin' },
);
