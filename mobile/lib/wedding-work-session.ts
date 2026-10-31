import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';

interface EventSession { weddingId: string; eventId: string; uid: string }

/** One durable session per crew member/function, recoverable after reinstall. */
export function weddingWorkSessionId({ weddingId, eventId, uid }: EventSession): string {
  return `${uid}__wedding__${encodeURIComponent(weddingId)}__${encodeURIComponent(eventId)}`;
}

function onRoster(event: Record<string, any>, uid: string): boolean {
  return [event.brideSide, event.groomSide].some(side => side && (
    side.teamLeadId === uid || side.photographerIds?.includes(uid) || side.videographerIds?.includes(uid)
  ));
}

export async function startWeddingWorkSession(input: EventSession & { workLogId?: string }): Promise<string> {
  const eventRef = doc(db, 'weddings', input.weddingId, 'events', input.eventId);
  const id = input.workLogId || weddingWorkSessionId(input);
  const logRef = doc(db, 'workLogs', id);
  return runTransaction(db, async transaction => {
    const eventSnap = await transaction.get(eventRef);
    if (!eventSnap.exists()) throw new Error('Event not found.');
    const event = eventSnap.data();
    if (!onRoster(event, input.uid)) throw new Error('You are no longer assigned to this event.');
    if (!['team_assigned', 'in_progress'].includes(event.status)) throw new Error('This event cannot start in its current status.');
    const session = await transaction.get(logRef);
    if (session.exists()) {
      const data = session.data();
      if (data.photographerId !== input.uid || data.parentId !== `${input.weddingId}__${input.eventId}` || data.submittedAt) {
        throw new Error('This work session has already ended. Ask the studio to check it.');
      }
      return id;
    }
    transaction.set(logRef, {
      parentType: 'weddingEvent', parentId: `${input.weddingId}__${input.eventId}`,
      weddingId: input.weddingId, weddingEventId: input.eventId, photographerId: input.uid,
      hoursWorked: 0, gpsLog: [], notes: '', submittedAt: null, startedAt: serverTimestamp(),
    });
    transaction.update(eventRef, { status: 'in_progress', updatedAt: serverTimestamp() });
    return id;
  });
}

export async function completeWeddingWorkSession(input: EventSession & { workLogId: string; hoursWorked: number; notes: string }): Promise<void> {
  if (!Number.isFinite(input.hoursWorked) || input.hoursWorked < 0.5 || input.hoursWorked > 24) throw new Error('Enter hours between 0.5 and 24.');
  const eventRef = doc(db, 'weddings', input.weddingId, 'events', input.eventId);
  const logRef = doc(db, 'workLogs', input.workLogId);
  await runTransaction(db, async transaction => {
    const eventSnap = await transaction.get(eventRef);
    const logSnap = await transaction.get(logRef);
    if (!eventSnap.exists()) throw new Error('Event not found.');
    const event = eventSnap.data();
    if (!onRoster(event, input.uid)) throw new Error('You are no longer assigned to this event.');
    if (!logSnap.exists() || logSnap.data().photographerId !== input.uid || logSnap.data().parentId !== `${input.weddingId}__${input.eventId}`) throw new Error('This work session does not belong to you or this event.');
    if (logSnap.data().submittedAt) return;
    if (!['in_progress', 'completed', 'delivered'].includes(event.status)) throw new Error('This event cannot be completed in its current status.');
    transaction.update(logRef, { hoursWorked: input.hoursWorked, notes: input.notes.trim(), submittedAt: serverTimestamp() });
    // Another crew member may already have closed the shared event. Their
    // completion must not prevent this person's hours from being submitted.
    if (event.status === 'in_progress') transaction.update(eventRef, { status: 'completed', updatedAt: serverTimestamp() });
  });
}
