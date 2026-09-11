/** Convert Admin SDK timestamps so client JSON can feed `toDate()`. */

function timestampToIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value !== 'object') return null;
  const rec = value as {
    toDate?: () => Date;
    seconds?: number;
    nanoseconds?: number;
    _seconds?: number;
    _nanoseconds?: number;
  };
  if (typeof rec.toDate === 'function') {
    try {
      const d = rec.toDate();
      return d instanceof Date && !Number.isNaN(d.getTime())
        ? d.toISOString()
        : null;
    } catch {
      return null;
    }
  }
  const seconds = rec.seconds ?? rec._seconds;
  if (typeof seconds === 'number') {
    const nanos = rec.nanoseconds ?? rec._nanoseconds ?? 0;
    const d = new Date(seconds * 1000 + Math.floor(nanos / 1e6));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return null;
}

function looksLikeTimestamp(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const rec = value as {
    toDate?: unknown;
    seconds?: unknown;
    _seconds?: unknown;
    nanoseconds?: unknown;
    _nanoseconds?: unknown;
  };
  if (typeof rec.toDate === 'function') return true;
  const hasSeconds =
    typeof rec.seconds === 'number' || typeof rec._seconds === 'number';
  const hasNanos =
    rec.nanoseconds == null ||
    rec._nanoseconds == null ||
    typeof rec.nanoseconds === 'number' ||
    typeof rec._nanoseconds === 'number';
  return hasSeconds && hasNanos && Object.keys(rec).length <= 4;
}

function isDocRef(value: object): boolean {
  return (
    'firestore' in value &&
    typeof (value as { path?: unknown }).path === 'string' &&
    typeof (value as { id?: unknown }).id === 'string'
  );
}

export function serializeFirestoreData(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const walk = (value: unknown, depth: number): unknown => {
    if (value == null || depth > 12) return value;
    if (Array.isArray(value)) return value.map((item) => walk(item, depth + 1));
    if (looksLikeTimestamp(value)) {
      return timestampToIso(value) ?? value;
    }
    if (typeof value === 'object') {
      if (isDocRef(value)) return (value as { path: string }).path;
      const out: Record<string, unknown> = {};
      for (const [key, nested] of Object.entries(
        value as Record<string, unknown>,
      )) {
        if (key === '_firestore' || key === 'firestore') continue;
        out[key] = walk(nested, depth + 1);
      }
      return out;
    }
    return value;
  };
  return walk(data, 0) as Record<string, unknown>;
}
