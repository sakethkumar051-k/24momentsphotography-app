import type { WeddingEventDocument } from '@/types';

function minutes(value: string | null | undefined): number | null {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Ignore unknown times and count legitimate shoots crossing midnight. */
export function coverageHours(events: Array<Pick<WeddingEventDocument, 'startTime' | 'endTime'>>) {
  let totalMinutes = 0;
  let scheduledCount = 0;
  for (const event of events) {
    const start = minutes(event.startTime);
    const end = minutes(event.endTime);
    if (start === null || end === null) continue;
    scheduledCount++;
    totalMinutes += end >= start ? end - start : 24 * 60 - start + end;
  }
  return { hours: totalMinutes / 60, scheduledCount };
}
