import { collectionGroup, query, where, getDocs, limit } from 'firebase/firestore';
import { db } from './firebase';
import type { WeddingEventDocument } from '../types';

type AssignedRole = 'team_lead' | 'photographer' | 'videographer';
type JobSide = 'bride' | 'groom';
export interface AssignedEvent extends WeddingEventDocument {
  couple: string;
  myRole: AssignedRole;
  mySide: JobSide;
}

export async function fetchAssignedEvents(uid: string): Promise<AssignedEvent[]> {
  const queries = [
    { side: 'bride' as const, role: 'photographer' as const, field: 'brideSide.photographerIds' },
    { side: 'bride' as const, role: 'videographer' as const, field: 'brideSide.videographerIds' },
    { side: 'groom' as const, role: 'photographer' as const, field: 'groomSide.photographerIds' },
    { side: 'groom' as const, role: 'videographer' as const, field: 'groomSide.videographerIds' },
    { side: 'bride' as const, role: 'team_lead' as const, field: 'brideSide.teamLeadId' },
    { side: 'groom' as const, role: 'team_lead' as const, field: 'groomSide.teamLeadId' },
  ];
  const results = await Promise.all(queries.map(async assignment => {
    const snap = await getDocs(query(collectionGroup(db, 'events'),
      where(assignment.field, assignment.role === 'team_lead' ? '==' : 'array-contains', uid), limit(200)));
    return snap.docs.map(doc => {
      const event = doc.data() as WeddingEventDocument;
      return {
        ...event, id: doc.id, weddingId: event.weddingId || doc.ref.parent.parent?.id || '',
        couple: event.brideName && event.groomName ? `${event.brideName} & ${event.groomName}` : event.customerName || 'Wedding',
        myRole: assignment.role, mySide: assignment.side,
      };
    });
  }));
  const events = new Map<string, AssignedEvent>();
  for (const event of results.flat()) {
    const key = `${event.weddingId}/${event.id}`;
    if (!events.has(key)) events.set(key, event);
  }
  return [...events.values()];
}
