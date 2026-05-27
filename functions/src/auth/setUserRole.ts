import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { db, auth } from '../lib/admin';
import { FieldValue } from 'firebase-admin/firestore';

const inputSchema = z.object({
  uid: z.string().min(1),
  role: z.enum(['photographer', 'customer']),
});

export const setUserRole = onCall({ region: 'asia-south1' }, async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Must be logged in');
  }

  const callerDoc = await db.collection('users').doc(request.auth.uid).get();
  if (callerDoc.data()?.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Admin only');
  }

  let input;
  try {
    input = inputSchema.parse(request.data);
  } catch {
    throw new HttpsError('invalid-argument', 'Invalid input');
  }

  try {
    await auth.setCustomUserClaims(input.uid, { role: input.role });
    await db.collection('users').doc(input.uid).update({
      role: input.role,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { success: true };
  } catch (err) {
    console.error('setUserRole error:', err);
    throw new HttpsError('internal', 'Operation failed');
  }
});
