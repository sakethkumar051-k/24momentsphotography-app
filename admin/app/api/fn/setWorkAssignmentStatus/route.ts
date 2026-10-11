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
    const transition = await adminDb.runTransaction(async transaction => {
      const snap = await transaction.get(ref);
      if (!snap.exists) throw new FnError('Assignment not found', 404);
      const assignment = snap.data()!;
      if (ctx.role !== 'admin' && assignment.assigneeUid !== ctx.uid) {
        throw new FnError('Not your assignment', 403);
      }
      if (assignment.status === input.status) return { changed: false, assignment };
      const update: Record<string, unknown> = {
        status: input.status,
        updatedAt: FieldValue.serverTimestamp(),
        blockedReason: input.status === 'blocked' ? input.blockedReason ?? '' : null,
        completedAt: input.status === 'done' ? FieldValue.serverTimestamp() : null,
      };
      if (input.status === 'in_progress' && !assignment.startedAt) {
        update.startedAt = FieldValue.serverTimestamp();
      }
      transaction.update(ref, update);
      return { changed: true, assignment };
    });

    if (transition.changed && (input.status === 'done' || input.status === 'blocked')) {
      const assignment = transition.assignment;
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
      ).catch(error => {
        // The status was committed already. A notification outage must not
        // make the client retry a successful update.
        console.error('Assignment status notification failed:', error);
      });
    }

    return { success: true, changed: transition.changed };
  },
  { schema: Schema, requireRole: ['admin', 'team_lead', 'photographer', 'videographer', 'editor'] },
);
