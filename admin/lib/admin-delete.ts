import { adminAuth, adminDb } from './firebase-admin';

const STAFF_ROLES = new Set(['team_lead', 'photographer', 'videographer', 'editor']);

async function deleteQuery(query: FirebaseFirestore.Query): Promise<void> {
  while (true) {
    const snapshot = await query.limit(400).get();
    if (snapshot.empty) return;
    const batch = adminDb.batch();
    snapshot.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
  }
}

/**
 * Permanently remove a wedding or booking and every record that only exists
 * because of it (functions, chat, installments, payments, deliveries, crew
 * assignments, storage/gear records, change requests and notifications).
 */
export async function deleteJob(kind: 'wedding' | 'booking', id: string): Promise<boolean> {
  const ref = adminDb.collection(kind === 'wedding' ? 'weddings' : 'bookings').doc(id);
  if (!(await ref.get()).exists) return false;
  const field = kind === 'wedding' ? 'weddingId' : 'bookingId';
  for (const collection of ['installments', 'payments', 'deliveries', 'workAssignments', 'storageRecords', 'gearCheckouts', 'changeRequests']) {
    await deleteQuery(adminDb.collection(collection).where(field, '==', id));
  }
  // Work assignments for bookings were sometimes stored with only parentId.
  if (kind === 'booking') await deleteQuery(adminDb.collection('workAssignments').where('parentId', '==', id));
  await deleteQuery(adminDb.collection('notifications').where(`data.${field}`, '==', id));
  // Removes the document and all subcollections (events, their chats, messages).
  await adminDb.recursiveDelete(ref);
  return true;
}

export class DeleteMemberError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

/**
 * Remove a crew member's sign-in and profile. Past job, payment and salary
 * records keep their uid so studio history stays intact.
 */
export async function deleteTeamMember(uid: string, actingAdminUid: string): Promise<void> {
  if (uid === actingAdminUid) throw new DeleteMemberError('You cannot delete your own account here.', 400);
  const ref = adminDb.collection('users').doc(uid);
  const snap = await ref.get();
  if (!snap.exists || !STAFF_ROLES.has(String(snap.data()?.role))) {
    throw new DeleteMemberError('Team member not found.', 404);
  }
  try {
    await adminAuth.deleteUser(uid);
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
  }
  await deleteQuery(adminDb.collection('notifications').where('userId', '==', uid));
  await ref.delete();
}
