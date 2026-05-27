import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../lib/admin';
import { notifyAllAdmins } from '../notifications/send';

const inputSchema = z.object({
  assignmentId: z.string().min(1),
  status: z.enum(['pending', 'in_progress', 'done', 'blocked']),
  blockedReason: z.string().max(500).optional(),
});

export const setWorkAssignmentStatus = onCall(
  { region: 'asia-south1' },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }
    let input: z.infer<typeof inputSchema>;
    try {
      input = inputSchema.parse(request.data);
    } catch {
      throw new HttpsError('invalid-argument', 'Invalid input');
    }

    const ref = db.collection('workAssignments').doc(input.assignmentId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Assignment not found');
    }
    const assignment = snap.data()!;

    const callerSnap = await db
      .collection('users')
      .doc(request.auth.uid)
      .get();
    const isAdmin = callerSnap.data()?.role === 'admin';
    if (!isAdmin && assignment.assigneeUid !== request.auth.uid) {
      throw new HttpsError('permission-denied', 'Not your assignment');
    }

    const update: Record<string, unknown> = {
      status: input.status,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (input.status === 'in_progress' && !assignment.startedAt) {
      update.startedAt = FieldValue.serverTimestamp();
    }
    if (input.status === 'done') {
      update.completedAt = FieldValue.serverTimestamp();
    }
    if (input.status === 'blocked') {
      update.blockedReason = input.blockedReason ?? '';
    } else {
      update.blockedReason = null;
    }

    await ref.update(update);

    if (input.status === 'done' || input.status === 'blocked') {
      await notifyAllAdmins(
        `Assignment ${input.status === 'done' ? 'completed' : 'blocked'}`,
        `${assignment.assigneeName ?? 'Crew'} — ${assignment.title}`,
        { type: 'event_assigned', assignmentId: input.assignmentId },
      );
    }

    return { success: true };
  },
);
