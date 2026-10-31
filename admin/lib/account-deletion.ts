import { FieldValue } from 'firebase-admin/firestore';
import { adminAuth, adminDb } from './firebase-admin';
import { FnError } from './api-fn';
import { deleteObject, mediaStorageConfigured, R2_PUBLIC_URL } from './r2';

async function deleteQuery(query: FirebaseFirestore.Query): Promise<void> {
  while (true) {
    const snapshot = await query.limit(400).get();
    if (snapshot.empty) return;
    const batch = adminDb.batch();
    snapshot.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
  }
}

/** Save deletion work before removing URLs, so a storage outage cannot lose it. */
async function removeDeliveryRecords(query: FirebaseFirestore.Query, requestRef: FirebaseFirestore.DocumentReference) {
  while (true) {
    const deliveries = await query.limit(100).get();
    if (deliveries.empty) return;
    const batch = adminDb.batch();
    for (const doc of deliveries.docs) {
      const data = doc.data();
      const keys = Array.from(new Set((data.r2Keys ?? []).filter((key: unknown) => typeof key === 'string' && key)));
      const urls = Array.from(new Set([...(data.photoUrls ?? []), ...(data.thumbnailUrls ?? []), ...(data.videoUrls ?? [])]
        .filter((url: unknown) => typeof url === 'string' && url)));
      if (keys.length || urls.length) batch.set(requestRef.collection('media').doc(doc.id), { keys, urls, status: 'pending' });
      batch.delete(doc.ref);
    }
    await batch.commit();
  }
}

async function cleanupPersonalRecords(uid: string, requestRef: FirebaseFirestore.DocumentReference) {
  for (const kind of ['bookings', 'weddings']) {
    const jobs = await adminDb.collection(kind).where('customerId', '==', uid).get();
    for (const job of jobs.docs) {
      const jobPatch: Record<string, unknown> = {
        customerName: 'Deleted account', customerPhone: '', customerEmail: '', notes: '', adminNotes: '',
        specialRequests: '',
        personalDataDeletedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      };
      if (kind === 'weddings') Object.assign(jobPatch, { brideName: '', groomName: '', coupleName: '', brideSideContact: null, groomSideContact: null });
      await job.ref.update(jobPatch);
      await deleteQuery(job.ref.collection('messages'));
      const field = kind === 'bookings' ? 'bookingId' : 'weddingId';
      await removeDeliveryRecords(adminDb.collection('deliveries').where(field, '==', job.id), requestRef);
      await deleteQuery(adminDb.collection('notifications').where(`data.${field}`, '==', job.id));
      // Old work/storage labels copied customer names. Keep the job references,
      // crew hours and physical disk paths required for studio obligations.
      for (const collection of ['workAssignments', 'storageRecords']) {
        const linked = await adminDb.collection(collection).where(field, '==', job.id).get();
        for (const doc of linked.docs) await doc.ref.update(collection === 'workAssignments'
          ? { parentLabel: 'Deleted account', description: '' } : { bookingRef: 'Deleted account', notes: '' });
      }
      if (kind === 'weddings') {
        const events = await job.ref.collection('events').get();
        for (const event of events.docs) {
          await event.ref.update({ customerName: 'Deleted account', customerPhone: '', brideName: '', groomName: '', notes: '', personalDataDeletedAt: FieldValue.serverTimestamp() });
          await deleteQuery(event.ref.collection('messages'));
        }
      }
    }
  }
  for (const [collection, field] of [['notifications', 'userId'], ['changeRequests', 'customerId'], ['ratings', 'customerId'], ['weddingInquiryRequests', 'uid']]) {
    await deleteQuery(adminDb.collection(collection).where(field, '==', uid));
  }
}

/** External cleanup can remain pending without restoring the deleted account. */
async function cleanupMedia(requestRef: FirebaseFirestore.DocumentReference): Promise<boolean> {
  const pending = await requestRef.collection('media').where('status', '==', 'pending').get();
  if (pending.empty) return true;
  if (!mediaStorageConfigured()) return false;
  let complete = true;
  for (const entry of pending.docs) {
    try {
      const data = entry.data();
      const keys = new Set<string>(data.keys ?? []);
      const publicPrefix = `${R2_PUBLIC_URL.replace(/\/+$/, '')}/`;
      let managed = true;
      for (const url of data.urls ?? []) {
        if (typeof url === 'string' && url.startsWith(publicPrefix)) keys.add(url.slice(publicPrefix.length));
        else managed = false; // An external host needs a studio/manual cleanup.
      }
      for (const key of Array.from(keys)) {
        // Never remove an asset that remains attached to another customer's
        // delivery, including old deliveries that only stored public URLs.
        let shared = false;
        for (const [field, value] of [['r2Keys', key], ['photoUrls', publicPrefix + key], ['thumbnailUrls', publicPrefix + key], ['videoUrls', publicPrefix + key]]) {
          const others = await adminDb.collection('deliveries').where(field, 'array-contains', value).limit(1).get();
          if (!others.empty) { shared = true; break; }
        }
        if (!shared) await deleteObject(key);
      }
      if (managed) await entry.ref.update({ status: 'completed', keys: [], urls: [], completedAt: FieldValue.serverTimestamp() });
      else complete = false;
    } catch {
      complete = false;
    }
  }
  return complete;
}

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
  if (request.data()?.status === 'completed' && request.data()?.cleanupVersion === 2) return;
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
  // Minimal booking/payment/service records remain for existing obligations.
  const profilePhotoUrl = profile.data()?.profilePhotoUrl;
  if (typeof profilePhotoUrl === 'string' && profilePhotoUrl) {
    await requestRef.collection('media').doc('profile-photo').set({ keys: [], urls: [profilePhotoUrl], status: 'pending' });
  }
  await profileRef.set({
    uid, role: 'customer', name: 'Deleted account', isActive: false,
    deletedAt: FieldValue.serverTimestamp(),
  });
  if (request.data()?.firestoreCleanupCompleted !== true) {
    await cleanupPersonalRecords(uid, requestRef);
    await requestRef.update({ firestoreCleanupCompleted: true });
  }
  const mediaComplete = await cleanupMedia(requestRef);
  await requestRef.update(mediaComplete
    ? { status: 'completed', cleanupStage: 'completed', cleanupVersion: 2, mediaCleanupPending: false, completedAt: FieldValue.serverTimestamp() }
    : { status: 'retry', cleanupStage: 'media', cleanupVersion: 2, mediaCleanupPending: true });
}
