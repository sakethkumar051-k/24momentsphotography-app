import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from './firebase-admin';
import { FnError } from './api-fn';

/** Keep a durable, non-contact record so interrupted cleanup can be retried. */
export async function deleteCustomerAccount(uid: string): Promise<void> {
  const requestRef = adminDb.collection('accountDeletions').doc(uid);
  await adminDb.runTransaction(async tx => {
    const existing = await tx.get(requestRef);
    if (existing.exists) return;
    const profile = await tx.get(adminDb.collection('users').doc(uid));
    if (!profile.exists || profile.data()?.role !== 'customer') {
      throw new FnError('This deletion flow is for customer accounts', 403);
    }
    tx.create(requestRef, {
      uid, status: 'pending', requestedByUid: uid,
      requestedAt: FieldValue.serverTimestamp(),
    });
  });
  await finishCustomerAccountDeletion(uid);
}

export async function finishCustomerAccountDeletion(uid: string): Promise<void> {
  const requestRef = adminDb.collection('accountDeletions').doc(uid);
  const request = await requestRef.get();
  if (!request.exists || request.data()?.requestedByUid !== uid) {
    throw new FnError('No customer deletion request exists', 404);
  }
  if (request.data()?.status === 'completed') return;
  const profileRef = adminDb.collection('users').doc(uid);
  const profile = await profileRef.get();
  if (profile.exists && profile.data()?.role !== 'customer') {
    await requestRef.update({ status: 'cancelled' });
    throw new FnError('This deletion flow is for customer accounts', 403);
  }
  await requestRef.update({ status: 'pending' });

  // Do not deactivate the profile before Auth succeeds. On Auth failure the
  // customer can still sign in and retry rather than becoming locked out.
  try {
    await adminAuth.deleteUser(uid);
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') {
      // Restore ordinary access when Auth has not been deleted. If this
      // recovery write fails, the durable pending job still allows web/admin
      // cleanup while Firestore continues to protect the account's data.
      await requestRef.update({ status: 'retry' });
      throw error;
    }
  }
  // The tombstone denies old-token access and contains no profile contacts.
  // Retained booking, payment and service records are disclosed in the UI.
  await profileRef.set({
    uid, role: 'customer', name: 'Deleted account', isActive: false,
    deletedAt: FieldValue.serverTimestamp(),
  });
  while (true) {
    const notices = await adminDb.collection('notifications').where('userId', '==', uid).limit(400).get();
    if (notices.empty) break;
    const batch = adminDb.batch();
    notices.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
  }
  await requestRef.update({ status: 'completed', completedAt: FieldValue.serverTimestamp() });
}
