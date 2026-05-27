import { z } from 'zod';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';

interface CrewContact {
  uid: string;
  name: string;
  role: string;
  phone: string | null;
  lastSeenLocation: { lat: number; lng: number; at: number } | null;
}

const Schema = z.discriminatedUnion('target', [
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

export const POST = defineFn(
  async (ctx, input): Promise<{ contacts: CrewContact[] }> => {
    const callerSnap = await adminDb.collection('users').doc(ctx.uid).get();
    const role = ctx.role ?? callerSnap.data()?.role;
    const isAdmin = role === 'admin';

    let crewUids: string[] = [];

    if (input.target === 'booking') {
      const snap = await adminDb
        .collection('bookings')
        .doc(input.bookingId)
        .get();
      if (!snap.exists) throw new FnError('Booking not found', 404);
      const booking = snap.data()!;
      const isCustomer = booking.customerId === ctx.uid;
      if (!isAdmin && !isCustomer) {
        throw new FnError('Not your booking', 403);
      }
      if (
        !isAdmin &&
        booking.advance?.status !== 'paid' &&
        booking.paymentStatus !== 'paid'
      ) {
        throw new FnError(
          'Crew contact unlocks after advance is paid',
          409,
        );
      }
      if (booking.assignedPhotographerId) {
        crewUids.push(booking.assignedPhotographerId);
      }
    } else {
      const wedSnap = await adminDb
        .collection('weddings')
        .doc(input.weddingId)
        .get();
      if (!wedSnap.exists) throw new FnError('Wedding not found', 404);
      const wedding = wedSnap.data()!;
      const isCustomer = wedding.customerId === ctx.uid;
      if (!isAdmin && !isCustomer) {
        throw new FnError('Not your wedding', 403);
      }
      if (!isAdmin && wedding.advance?.status !== 'paid') {
        throw new FnError(
          'Crew contact unlocks after advance is paid',
          409,
        );
      }
      const eventSnap = await adminDb
        .collection('weddings')
        .doc(input.weddingId)
        .collection('events')
        .doc(input.eventId)
        .get();
      if (!eventSnap.exists) throw new FnError('Event not found', 404);
      const event = eventSnap.data()!;
      const collectIds = (
        side:
          | {
              teamLeadId?: string | null;
              photographerIds?: string[];
              videographerIds?: string[];
            }
          | undefined,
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
    if (crewUids.length === 0) return { contacts: [] };

    const userDocs = await Promise.all(
      crewUids.map((uid) => adminDb.collection('users').doc(uid).get()),
    );

    const lastSeenByUid = new Map<
      string,
      { lat: number; lng: number; at: number }
    >();
    await Promise.all(
      crewUids.map(async (uid) => {
        try {
          const snap = await adminDb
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
          if (
            last &&
            typeof last.lat === 'number' &&
            typeof last.lng === 'number'
          ) {
            lastSeenByUid.set(uid, {
              lat: last.lat,
              lng: last.lng,
              at: last.timestamp?.toMillis?.() ?? Date.now(),
            });
          }
        } catch {
          // ignore — index may not exist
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
  { schema: Schema },
);
