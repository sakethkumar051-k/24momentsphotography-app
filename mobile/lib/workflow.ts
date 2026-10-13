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

export function calendarDaysUntil(date: Date | null, now = new Date()): number | null {
  if (!date || !Number.isFinite(date.getTime())) return null;
  const day = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
  return Math.round((day(date) - day(now)) / 86400000);
}

export function crewEventList<T extends Pick<WeddingEventDocument, 'status' | 'eventDate'>>(events: T[], view: 'active' | 'completed'): T[] {
  return events.filter(event => String(event.status) !== 'cancelled' && (['completed', 'delivered'].includes(event.status)) === (view === 'completed'))
    .sort((a, b) => {
      if (view === 'active' && (a.status === 'in_progress') !== (b.status === 'in_progress')) {
        return a.status === 'in_progress' ? -1 : 1;
      }
      const aTime = a.eventDate?.toDate?.()?.getTime();
      const bTime = b.eventDate?.toDate?.()?.getTime();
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
