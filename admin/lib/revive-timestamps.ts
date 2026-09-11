import { Timestamp } from 'firebase/firestore';

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

function timestampFromUnknown(value: unknown): Timestamp | null {
  if (typeof value === 'string' && ISO_RE.test(value)) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : Timestamp.fromDate(d);
  }
  if (!value || typeof value !== 'object') return null;
  const rec = value as {
    _seconds?: unknown;
    seconds?: unknown;
    _nanoseconds?: unknown;
    nanoseconds?: unknown;
  };
  const seconds =
    typeof rec._seconds === 'number'
      ? rec._seconds
      : typeof rec.seconds === 'number'
        ? rec.seconds
        : null;
  if (seconds == null) return null;
  const keys = Object.keys(rec);
  if (
    keys.some(
      (k) =>
        k !== 'seconds' &&
        k !== 'nanoseconds' &&
        k !== '_seconds' &&
        k !== '_nanoseconds',
    )
  ) {
    return null;
  }
  const nanos =
    typeof rec._nanoseconds === 'number'
      ? rec._nanoseconds
      : typeof rec.nanoseconds === 'number'
        ? rec.nanoseconds
        : 0;
  return new Timestamp(seconds, nanos);
}

export function reviveTimestamps<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => reviveTimestamps(v)) as unknown as T;
  }
  const ts = timestampFromUnknown(value);
  if (ts) return ts as unknown as T;
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = reviveTimestamps(v);
    }
    return out as T;
  }
  return value;
}