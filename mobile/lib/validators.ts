/**
 * Shared field validators for mobile forms.
 * Indian mobile: 10 digits starting 6–9, optional +91 / leading 0.
 */

export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function digitsOnly(input: string): string {
  return (input || '').replace(/\D/g, '');
}

export function normalizeIndianMobile(input: string): string {
  let d = digitsOnly(input);
  if (d.startsWith('91') && d.length === 12) d = d.slice(2);
  if (d.startsWith('0') && d.length === 11) d = d.slice(1);
  return d;
}

export function isValidIndianMobile(input: string): boolean {
  return /^[6-9]\d{9}$/.test(normalizeIndianMobile(input));
}

export function isValidEmail(input: string): boolean {
  return EMAIL_REGEX.test(input.trim().toLowerCase());
}

export function isValidGstin(input: string): boolean {
  return GSTIN_REGEX.test(input.trim().toUpperCase());
}

export function isValidHHmm(input: string): boolean {
  const t = input.trim();
  if (!/^\d{2}:\d{2}$/.test(t)) return false;
  const [h, m] = t.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

/** Inquiry event times may be unknown; if supplied, require a complete valid pair. */
export function isValidOptionalTimeRange(start: string, end: string): boolean {
  const hasStart = start.trim().length > 0;
  const hasEnd = end.trim().length > 0;
  if (!hasStart && !hasEnd) return true;
  return hasStart && hasEnd && isValidHHmm(start) && isValidHHmm(end);
}

/** Parse a local YYYY-MM-DD calendar day without accepting JS rollover. */
export function parseYmdToMillis(ymd: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) return null;
  return date.getTime();
}

export function phoneError(
  input: string,
  opts?: { optional?: boolean },
): string | null {
  const t = (input || '').trim();
  if (!t) return opts?.optional ? null : 'Enter a 10-digit mobile number';
  if (!isValidIndianMobile(t)) {
    return 'Enter a valid 10-digit Indian mobile (starts with 6–9)';
  }
  return null;
}

export function emailError(
  input: string,
  opts?: { optional?: boolean },
): string | null {
  const t = (input || '').trim();
  if (!t) return opts?.optional ? null : 'Enter an email address';
  if (!isValidEmail(t)) return 'Enter a valid email address';
  return null;
}

export function nameError(input: string): string | null {
  const t = (input || '').trim().replace(/\s+/g, ' ');
  if (t.length < 2) return 'Enter a name (at least 2 characters)';
  if (t.length > 80) return 'Name is too long';
  if (!/[A-Za-z\u0900-\u097F]/.test(t)) return 'Name must include letters';
  return null;
}

export function gstinError(
  input: string,
  opts?: { optional?: boolean },
): string | null {
  const t = (input || '').trim();
  if (!t) return opts?.optional ? null : 'GSTIN is required';
  if (!isValidGstin(t)) return 'Enter a valid 15-character GSTIN';
  return null;
}

export function passwordError(input: string, min = 6): string | null {
  if (!input) return `Password must be at least ${min} characters`;
  if (input.length < min) return `Password must be at least ${min} characters`;
  return null;
}

export function timeHHmmError(input: string): string | null {
  if (!isValidHHmm(input)) return 'Use 24-hour time like 14:00';
  return null;
}

export function locationError(input: string, min = 3): string | null {
  const t = (input || '').trim();
  if (t.length < min) return `Enter a location (at least ${min} characters)`;
  return null;
}

/** Combine the two native pickers using the phone's local timezone. */
export function bookingDateTime(date: Date, time: Date, now = new Date()): Date | null {
  const combined = new Date(
    date.getFullYear(), date.getMonth(), date.getDate(),
    time.getHours(), time.getMinutes(),
  );
  return combined.getTime() > now.getTime() ? combined : null;
}
