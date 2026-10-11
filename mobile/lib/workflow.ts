import type { WorkAssignmentDocument, WorkAssignmentStatus } from '../types';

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
