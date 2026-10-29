import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { enqueueNotifications, pendingNotifications, deliverStoredNotifications, type StoredNotification } from '@/lib/transaction-notifications';

const Schema = z.object({
  bookingId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  workLog: z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/), hoursWorked: z.number().min(0.5).max(24), notes: z.string().trim().max(2000).default('') }).optional(),
  updates: z.object({
    serviceRequirements: z.object({photography:z.number().int().min(0).max(99).optional(),videography:z.number().int().min(0).max(99).optional(),cinematic:z.number().int().min(0).max(99).optional(),candid:z.number().int().min(0).max(99).optional(),drone:z.number().int().min(0).max(99).optional(),led:z.number().int().min(0).max(99).optional(),live:z.number().int().min(0).max(99).optional(),album:z.number().int().min(0).max(99).optional()}).strict().optional(),
    customLabel: z.string().trim().max(120).nullable().optional(),
    coverageSide: z.enum(['bride','groom','both']).nullable().optional(),
    status: z.enum(['pending', 'confirmed', 'in_progress', 'completed', 'delivered', 'declined', 'cancelled']).optional(),
    price: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
    assignedPhotographerId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).nullable().optional(),
    // Accepted for old clients; the saved name is resolved from the roster.
    assignedPhotographerName: z.string().optional(),
    declineReason: z.string().trim().max(500).nullable().optional(),
  }).strict(),
});

export const POST = defineFn(async (ctx, input) => {
  const ref = adminDb.collection('bookings').doc(input.bookingId);
  const outcome = await adminDb.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new FnError('Booking not found', 404);
    const before = snapshot.data()!;
    const change: Record<string, unknown> = { ...input.updates };
    delete change.assignedPhotographerName;
    if (ctx.role !== 'admin') {
      if (before.assignedPhotographerId !== ctx.uid) throw new FnError('Not your booking', 403);
      if (Object.keys(change).some(key => key !== 'status') || !['in_progress', 'completed'].includes(String(change.status))) {
        throw new FnError('Crew can only start or complete their assigned booking', 403);
      }
      if (change.status !== before.status &&
        !(before.status === 'confirmed' && change.status === 'in_progress') &&
        !(before.status === 'in_progress' && change.status === 'completed')) {
        throw new FnError('The booking status changed. Refresh before continuing.', 409);
      }
    }
    if (input.updates.assignedPhotographerId !== undefined) {
      if (input.updates.assignedPhotographerId) {
        const member = await tx.get(adminDb.collection('users').doc(input.updates.assignedPhotographerId));
        if (!member.exists || (member.data()?.role !== 'photographer' && !member.data()?.capabilities?.includes('photographer')) || member.data()?.isActive === false) {
          throw new FnError('Choose an active photographer', 400);
        }
        change.assignedPhotographerName = member.data()?.name || 'Photographer';
      } else change.assignedPhotographerName = null;
    }
    let workLogId: string | null = null;
    let workLogWrite: { ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown>; create: boolean } | null = null;
    if (ctx.role !== 'admin' && change.status === 'in_progress') {
      const logs = await tx.get(adminDb.collection('workLogs').where('bookingId', '==', input.bookingId));
      const existing = logs.docs.find(doc => doc.data().photographerId === ctx.uid && !doc.data().submittedAt)
        || (before.status === 'in_progress' ? logs.docs.find(doc => doc.data().photographerId === ctx.uid) : undefined);
      const logRef = existing?.ref || adminDb.collection('workLogs').doc();
      workLogId = logRef.id;
      if (!existing) workLogWrite = { ref: logRef, create: true, data: {
        bookingId: input.bookingId, photographerId: ctx.uid, hoursWorked: 0,
        gpsLog: [], notes: '', submittedAt: null,
      } };
    }
    if (ctx.role !== 'admin' && change.status === 'completed') {
      if (!input.workLog) throw new FnError('Enter your work hours before completing the booking', 400);
      const logRef = adminDb.collection('workLogs').doc(input.workLog.id);
      const log = await tx.get(logRef);
      if (!log.exists || log.data()?.bookingId !== input.bookingId || log.data()?.photographerId !== ctx.uid) {
        throw new FnError('Work session does not belong to this booking and crew member', 403);
      }
      workLogId = logRef.id;
      if (before.status !== 'completed') workLogWrite = { ref: logRef, create: false, data: {
        hoursWorked: input.workLog.hoursWorked, notes: input.workLog.notes, submittedAt: FieldValue.serverTimestamp(),
      } };
    }
    const after = { ...before, ...change };
    const changed = before.status !== after.status || before.assignedPhotographerId !== after.assignedPhotographerId;
    const revision = (before.notificationRevision || 0) + (changed ? 1 : 0);
    const sourceKey = `booking_${input.bookingId}_${revision}`;
    const events: StoredNotification[] = [];
    function notify(userId: string, title: string, body: string, type: string) {
      events.push({ id: `${sourceKey}_${userId}_${type}`, userId, title, body, data: { type, bookingId: input.bookingId } });
    }
    if (after.assignedPhotographerId && before.assignedPhotographerId !== after.assignedPhotographerId) {
      notify(String(after.assignedPhotographerId), 'New job assigned', `You have a new ${after.serviceType || 'photography'} booking`, 'job_assigned');
    }
    if (before.status !== after.status && after.customerId) {
      const messages: Record<string, [string, string, string]> = {
        confirmed: ['Booking confirmed', 'Your booking is confirmed', 'booking_confirmed'],
        declined: ['Booking request update', String(after.declineReason || 'The studio cannot take this booking. Please choose another date.'), 'booking_declined'],
        in_progress: ['Session in progress', 'Your event is now being photographed', 'session_in_progress'],
        completed: ['Session complete', 'Your session is complete. Photos are being prepared.', 'job_completed'],
        delivered: ['Your photos are ready', 'View and download your photos in the app', 'photos_ready'],
      };
      const message = messages[String(after.status)];
      if (message) notify(String(after.customerId), ...message);
      if (after.status === 'completed') {
        const admins = await tx.get(adminDb.collection('users').where('role', '==', 'admin'));
        for (const admin of admins.docs) notify(admin.id, 'Job completed', 'A photography session has been completed', 'job_completed');
      }
    }
    const stored = changed ? await enqueueNotifications(tx, sourceKey, events) : await pendingNotifications(tx, sourceKey);
    if (workLogWrite) {
      if (workLogWrite.create) tx.create(workLogWrite.ref, workLogWrite.data);
      else tx.update(workLogWrite.ref, workLogWrite.data);
    }
    tx.update(ref, { ...change, notificationRevision: revision, updatedAt: FieldValue.serverTimestamp() });
    return { events: stored, workLogId };
  });
  await deliverStoredNotifications(outcome.events);
  return { success: true, workLogId: outcome.workLogId };
}, { schema: Schema, requireRole: ['admin', 'photographer', 'videographer', 'team_lead', 'editor'] });
