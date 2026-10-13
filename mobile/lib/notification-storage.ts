/** Never read the old shared queue: its records have no reliable owner. */
export function notificationStorageKey(base: string, uid: string | null | undefined): string {
  if (!uid) throw new Error('Notification storage requires a signed-in account.');
  return `${base}:${uid}`;
}
