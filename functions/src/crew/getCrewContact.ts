import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { db } from '../lib/admin';

interface CrewContact {
  uid: string;
  name: string;
  role: string;
  phone: string | null;
  lastSeenLocation: { lat: number; lng: number; at: number } | null;
}

const inputSchema = z.discriminatedUnion('target', [
  z.object({
    target: z.literal('booking'),
    bookingId: z.string().min(1),
  }),
  z.object({
    target: z.literal('weddingEvent'),
    weddingId: z.string().min(1),
    eventId: z.string().min(1),
  }),
]);

/**
 * Reveals crew name + phone (and last GPS ping if available) for a given event.
 * Customer-only on events they own. We expose this through a callable rather
 * than relaxing Firestore rules so the user data stays locked down to admins
 * by default; crew details are only visible in the context of an event the
 * customer has actually paid for.
 */
export const getCrewContact = onCall(
  { region: 'asia-south1' },
  async (request): Promise<{ contacts: CrewContact[] }> => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'Must be signed in');
    }

    let input: z.infer<typeof inputSchema>;
    try {
      input = inputSchema.parse(request.data);
    } catch {
      throw new HttpsError('invalid-argument', 'Invalid input');
    }

    const callerUid = request.auth.uid;
    const callerSnap = await db.collection('users').doc(callerUid).get();
    if (!callerSnap.exists) {
      throw new HttpsError('not-found', 'Caller not found');
    }
    const callerRole = callerSnap.data()?.role;
    const isAdmin = callerRole === 'admin';

    let crewUids: string[] = [];

    if (input.target === 'booking') {
      const bookingSnap = await db
        .collection('bookings')
        .doc(input.bookingId)
        .get();
      if (!bookingSnap.exists) {
        throw new HttpsError('not-found', 'Booking not found');
      }
      const booking = bookingSnap.data()!;
      const isCustomer = booking.customerId === callerUid;
      if (!isAdmin && !isCustomer) {
        throw new HttpsError('permission-denied', 'Not your booking');
      }
      // Customer can only see contact after advance is paid (or, for legacy,
      // once payment is paid).
      if (
        !isAdmin &&
        booking.advance?.status !== 'paid' &&
        booking.paymentStatus !== 'paid'
      ) {
        throw new HttpsError(
          'failed-precondition',
          'Crew contact unlocks after advance is paid',
        );
      }
      if (booking.assignedPhotographerId) {
        crewUids.push(booking.assignedPhotographerId);
      }
    } else {
      const wedSnap = await db
        .collection('weddings')
        .doc(input.weddingId)
        .get();
      if (!wedSnap.exists) {
        throw new HttpsError('not-found', 'Wedding not found');
      }
      const wedding = wedSnap.data()!;
      const isCustomer = wedding.customerId === callerUid;
      if (!isAdmin && !isCustomer) {
        throw new HttpsError('permission-denied', 'Not your wedding');
      }
      if (!isAdmin && wedding.advance?.status !== 'paid') {
        throw new HttpsError(
          'failed-precondition',
          'Crew contact unlocks after advance is paid',
        );
      }
      const eventSnap = await db
        .collection('weddings')
        .doc(input.weddingId)
        .collection('events')
        .doc(input.eventId)
        .get();
      if (!eventSnap.exists) {
        throw new HttpsError('not-found', 'Event not found');
      }
      const event = eventSnap.data()!;
      const collectIds = (
        side: { teamLeadId?: string | null; photographerIds?: string[]; videographerIds?: string[] } | undefined,
      ) => {
        if (!side) return;
        if (side.teamLeadId) crewUids.push(side.teamLeadId);
        if (Array.isArray(side.photographerIds))
          crewUids.push(...side.photographerIds);
        if (Array.isArray(side.videographerIds))
          crewUids.push(...side.videographerIds);
      };
      collectIds(event.brideSide);
      collectIds(event.groomSide);
    }

    crewUids = Array.from(new Set(crewUids.filter(Boolean)));
    if (crewUids.length === 0) {
      return { contacts: [] };
    }

    const userDocs = await Promise.all(
      crewUids.map((uid) => db.collection('users').doc(uid).get()),
    );

    // Best-effort last-seen location from latest workLog (if any).
    const lastSeenByUid = new Map<
      string,
      { lat: number; lng: number; at: number }
    >();
    await Promise.all(
      crewUids.map(async (uid) => {
        const snap = await db
          .collection('workLogs')
          .where('photographerId', '==', uid)
          .orderBy('submittedAt', 'desc')
          .limit(1)
          .get();
        if (snap.empty) return;
        const log = snap.docs[0].data() as {
          gpsLog?: Array<{
            lat: number;
            lng: number;
            timestamp: { toMillis: () => number };
          }>;
        };
        const last = log.gpsLog?.[log.gpsLog.length - 1];
        if (last && typeof last.lat === 'number' && typeof last.lng === 'number') {
          lastSeenByUid.set(uid, {
            lat: last.lat,
            lng: last.lng,
            at: last.timestamp?.toMillis?.() ?? Date.now(),
          });
        }
      }),
    );

    const contacts: CrewContact[] = userDocs
      .filter((d) => d.exists)
      .map((d) => {
        const data = d.data() ?? {};
        return {
          uid: d.id,
          name: data.name ?? 'Crew',
          role: data.role ?? 'crew',
          phone: data.phone ?? null,
          lastSeenLocation: lastSeenByUid.get(d.id) ?? null,
        };
      });

    return { contacts };
  },
);
