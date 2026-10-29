import { collection, query, where, getDocs, limit } from 'firebase/firestore';
import { db } from './firebase';
import { WEDDING_EVENT_FULL_LABELS } from '../constants';
import { serviceTypeLabel } from './serviceTypeLabel';
import { fetchAssignedEvents } from './crew-events';
import { crewEventList } from './workflow';
import { crewWorkCapabilities } from './crew-capabilities';
import type { BookingDocument, WorkAssignmentDocument } from '../types';

export type HistoryItem = { id: string; title: string; subtitle: string; date: Date | null; location?: string; status: 'completed' | 'delivered'; href: string };

export async function fetchCrewHistory(uid: string, role: string, capabilities: readonly string[] = []): Promise<HistoryItem[]> {
  const work = crewWorkCapabilities(role, capabilities);
  const [edits, shoots] = await Promise.all([
    work.edits ? fetchEditHistory(uid) : Promise.resolve([]),
    work.shoots ? fetchShootHistory(uid) : Promise.resolve([]),
  ]);
  return [...edits, ...shoots].sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
}

async function fetchEditHistory(uid: string): Promise<HistoryItem[]> {
  const snap = await getDocs(query(collection(db, 'workAssignments'), where('assigneeUid', '==', uid), limit(500)));
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as WorkAssignmentDocument))
    .filter(item => item.status === 'done').map(item => ({
      id: 'edit-' + item.id, title: item.title || 'Completed edit', subtitle: item.description || 'Studio assignment',
      date: item.completedAt?.toDate?.() ?? item.workDate?.toDate?.() ?? null,
      status: 'completed' as const, href: '/(photographer)/assignments?view=completed',
    }));
}

async function fetchShootHistory(uid: string): Promise<HistoryItem[]> {
  const [snap, events] = await Promise.all([
    getDocs(query(collection(db, 'bookings'), where('assignedPhotographerId', '==', uid), limit(500))),
    fetchAssignedEvents(uid),
  ]);
  const bookings: HistoryItem[] = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as BookingDocument))
    .filter(item => item.status === 'completed' || item.status === 'delivered')
    .map(item => ({ id: 'booking-' + item.id, title: serviceTypeLabel(item.serviceType), subtitle: item.customerName,
      date: item.eventDate?.toDate?.() ?? null, location: item.eventLocation,
      status: item.status as 'completed' | 'delivered', href: `/(photographer)/job/${item.id}` }));
  const weddings: HistoryItem[] = crewEventList(events, 'completed').map(item => ({
    id: `event-${item.weddingId}-${item.id}`, title: item.customLabel || WEDDING_EVENT_FULL_LABELS[item.eventType] || 'Wedding event',
    subtitle: item.couple, date: item.eventDate?.toDate?.() ?? null, location: item.location,
    status: item.status === 'delivered' ? 'delivered' : 'completed', href: `/(photographer)/wedding-event/${item.weddingId}/${item.id}`,
  }));
  return [...bookings, ...weddings];
}
