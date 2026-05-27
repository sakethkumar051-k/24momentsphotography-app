import { Timestamp } from 'firebase/firestore';

function isAdminTimestampShape(
  v: unknown,
): v is { _seconds: number; _nanoseconds: number } {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as { _seconds?: unknown })._seconds === 'number' &&
    typeof (v as { _nanoseconds?: unknown })._nanoseconds === 'number'
  );
}

export function reviveTimestamps<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => reviveTimestamps(v)) as unknown as T;
  }
  if (isAdminTimestampShape(value)) {
    return new Timestamp(value._seconds, value._nanoseconds) as unknown as T;
  }
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = reviveTimestamps(v);
    }
    return out as T;
  }
  return value;
}
