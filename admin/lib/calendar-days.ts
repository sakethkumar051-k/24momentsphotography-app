/** Count calendar dates rather than rounding elapsed hours. */
export function calendarDaysUntil(date: Date | null | undefined, now = new Date()): number | null {
  if (!date || !Number.isFinite(date.getTime())) return null;
  const day = (value: Date) => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate());
  return Math.round((day(date) - day(now)) / 86400000);
}
