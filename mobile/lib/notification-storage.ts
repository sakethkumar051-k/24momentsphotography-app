/** Never read the old shared queue: its records have no reliable owner. */
export function notificationStorageKey(base: string, uid: string | null | undefined): string {
  if (!uid) throw new Error('Notification storage requires a signed-in account.');
  return `${base}:${uid}`;
}

const pendingUpdates = new Map<string, Promise<void>>();

/** Keep read/dismiss read-modify-write operations in order for each account. */
export async function serializeNotificationUpdate<T>(uid: string, update: () => Promise<T>): Promise<T> {
  if (!uid) throw new Error('Notification storage requires a signed-in account.');
  const previous = pendingUpdates.get(uid) ?? Promise.resolve();
  const operation = previous.then(update);
  const settled = operation.then(() => {}, () => {});
  pendingUpdates.set(uid, settled);
  try { return await operation; }
  finally { if (pendingUpdates.get(uid) === settled) pendingUpdates.delete(uid); }
}
