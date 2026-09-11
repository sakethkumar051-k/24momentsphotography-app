import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { notifyAllAdmins } from '@/lib/notifications';

const Schema = z.object({
  assignmentId: z.string().min(1),
  status: z.enum(['pending', 'in_progress', 'done', 'blocked']),
  blockedReason: z.string().max(500).optional(),
});

export const POST = defineFn(
  async (ctx, input) => {
    const ref = adminDb.collection('workAssignments').doc(input.assignmentId);
    const snap = await ref.get();
    if (!snap.exists) throw new FnError('Assignment not found', 404);
    const assignment = snap.data()!;

    const callerSnap = await adminDb.collection('users').doc(ctx.uid).get();
    const role = ctx.role ?? callerSnap.data()?.role;
    const isAdmin = role === 'admin';
    if (!isAdmin && assignment.assigneeUid !== ctx.uid) {
      throw new FnError('Not your assignment', 403);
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
        {
          type: 'work_status',
          assignmentId: input.assignmentId,
          ...(assignment.bookingId
            ? { bookingId: String(assignment.bookingId) }
            : {}),
          ...(assignment.weddingId
            ? {
                weddingId: String(assignment.weddingId),
                eventId: String(assignment.weddingEventId ?? assignment.eventId ?? ''),
              }
            : {}),
        },
      );
    }

    return { success: true };
  },
  { schema: Schema },
);
