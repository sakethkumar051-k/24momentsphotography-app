import type { WorkAssignmentDocument, WorkAssignmentStatus, WeddingEventDocument } from '../types';

/** Inclusive local dates; calendar arithmetic also handles daylight-saving changes. */
export function calendarWindow(now: Date, days: number): { start: Date; end: Date } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + days - 1);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

export function weddingVenue(wedding: { primaryLocation?: string | null; eventLocation?: string | null }): string {
  return wedding.primaryLocation?.trim() || wedding.eventLocation?.trim() || 'Venue not set';
}

export function eventStartMillis(date: Date | null | undefined, startTime?: string): number {
  if (!date || !Number.isFinite(date.getTime())) return 0;
  const at = new Date(date);
  if (startTime && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(startTime)) {
    const [hours, minutes] = startTime.split(':').map(Number);
    at.setHours(hours, minutes, 0, 0);
  }
  return at.getTime();
}

export function liveAssignments<T extends Pick<WorkAssignmentDocument, 'status' | 'workDate'>>(assignments: T[]): T[] {
  const rank = { in_progress: 0, blocked: 1, pending: 2, done: 3 };
  return assignments.filter(item => item.status !== 'done').sort((a, b) => {
    const priority = rank[a.status] - rank[b.status];
    if (priority) return priority;
    const at = a.workDate?.toDate?.()?.getTime() ?? Infinity;
    const bt = b.workDate?.toDate?.()?.getTime() ?? Infinity;
    return at - bt;
  });
}

export function calendarDaysUntil(date: Date | null, now = new Date()): number | null {
  if (!date || !Number.isFinite(date.getTime())) return null;
  const day = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
  return Math.round((day(date) - day(now)) / 86400000);
}

export function crewEventList<T extends Pick<WeddingEventDocument, 'status' | 'eventDate'> & { startTime?: string }>(events: T[], view: 'active' | 'completed'): T[] {
  return events.filter(event => String(event.status) !== 'cancelled' && (['completed', 'delivered'].includes(event.status)) === (view === 'completed'))
    .sort((a, b) => {
      if (view === 'active' && (a.status === 'in_progress') !== (b.status === 'in_progress')) {
        return a.status === 'in_progress' ? -1 : 1;
      }
      const aDate = a.eventDate?.toDate?.();
      const bDate = b.eventDate?.toDate?.();
      const aTime = aDate && Number.isFinite(aDate.getTime()) ? eventStartMillis(aDate, a.startTime) : undefined;
      const bTime = bDate && Number.isFinite(bDate.getTime()) ? eventStartMillis(bDate, b.startTime) : undefined;
      if (!Number.isFinite(aTime)) return Number.isFinite(bTime) ? 1 : 0;
      if (!Number.isFinite(bTime)) return -1;
      return view === 'completed' ? bTime! - aTime! : aTime! - bTime!;
    });
}

/** Local calendar grouping matches the date selected by the studio. */
export function groupAssignments(assignments: WorkAssignmentDocument[], view: 'active' | 'completed'): [string, WorkAssignmentDocument[]][] {
  const days = new Map<string, WorkAssignmentDocument[]>();
  for (const assignment of assignments) {
    if ((assignment.status === 'done') !== (view === 'completed')) continue;
    const date = assignment.workDate?.toDate?.();
    const day = date && Number.isFinite(date.getTime())
      ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      : 'Undated';
    days.set(day, [...(days.get(day) ?? []), assignment]);
  }
  return [...days.entries()].sort(([a], [b]) => {
    if (a === 'Undated') return 1;
    if (b === 'Undated') return -1;
    return view === 'completed' ? b.localeCompare(a) : a.localeCompare(b);
  });
}

export function assignmentNextStep(status: WorkAssignmentStatus): string {
  switch (status) {
    case 'pending': return 'Start when you begin. Log your hours as you go.';
    case 'in_progress': return 'Mark done when finished, or flag a blocker for the studio.';
    case 'blocked': return 'Contact the studio about the blocker. Resume when you can continue.';
    case 'done': return 'Work completed. You can still log your hours.';
  }
}

export function parseWorkHours(input: string): number | null {
  const text = input.trim();
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0.5 && value <= 24 ? value : null;
}
