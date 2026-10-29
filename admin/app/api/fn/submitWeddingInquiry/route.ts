import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { defineFn, FnError } from '@/lib/api-fn';
import { weddingInquirySchema } from '@/lib/wedding-inquiry';

/** Customer identity, crew and all commercial state are derived on the server. */
export const POST = defineFn(async (ctx, input) => {
  const requestRef = adminDb.collection('weddingInquiryRequests').doc(`${ctx.uid}_${input.requestId}`);
  const weddingRef = adminDb.collection('weddings').doc();
  // Normalized validated JSON makes identical retries safe, and detects edits
  // after a successful response was lost instead of silently discarding them.
  const fingerprint = JSON.stringify(input);
  return adminDb.runTransaction(async tx => {
    const prior = await tx.get(requestRef);
    if (prior.exists) {
      const saved = prior.data()!;
      if (saved.fingerprint !== fingerprint) throw new FnError('This enquiry reference was already used with different details. Open your saved enquiry to request a change.', 409);
      return { weddingId: String(saved.weddingId) };
    }
    const profile = await tx.get(adminDb.collection('users').doc(ctx.uid));
    if (!profile.exists) throw new FnError('Complete your customer profile before sending an enquiry.', 400);
    const customerName = String(profile.data()?.name || '').trim();
    const customerPhone = String(profile.data()?.phone || '').trim();
    if (!customerName || !customerPhone) throw new FnError('Add your name and phone number to your profile first.', 400);
    const now = FieldValue.serverTimestamp();
    const events = input.events.map(event => ({
      eventType: event.eventType,
      customLabel: event.customLabel,
      serviceRequirements: event.serviceRequirements,
      ...(event.coverageSide ? { coverageSide: event.coverageSide } : {}),
      eventDate: Timestamp.fromMillis(event.eventDateMillis),
      startTime: event.startTime,
      endTime: event.endTime,
      location: event.location,
    }));
    tx.create(weddingRef, {
      customerId: ctx.uid, customerName, customerPhone,
      brideName: input.brideName, groomName: input.groomName,
      brideSideContact: input.brideSideContact, groomSideContact: input.groomSideContact,
      weddingDate: Timestamp.fromMillis(input.weddingDateMillis), primaryLocation: input.primaryLocation,
      status: 'inquiry',
      quotation: { status: 'draft', totalAmount: null, lineItems: [], notes: '', createdAt: null, sentAt: null, acceptedAt: null, version: 0 },
      advance: { status: 'not_requested', amount: null, paidAmount: null, razorpayOrderId: null, razorpayPaymentId: null, requestedAt: null, paidAt: null },
      totalInstallments: 0, paidInstallmentsCount: 0,
      deliverables: input.deliverables, notes: input.notes,
      requestedEvents: events,
      createdAt: now, updatedAt: now,
    });
    for (let index = 0; index < events.length; index++) {
      const event = events[index];
      const emptyTeam = () => ({ teamLeadId: null, teamLeadName: null, photographerIds: [], photographerNames: [], videographerIds: [], videographerNames: [] });
      tx.create(weddingRef.collection('events').doc(`function-${index + 1}`), {
        ...event, weddingId: weddingRef.id, locationCoords: null, status: 'scheduled',
        brideName: input.brideName, groomName: input.groomName, customerName, customerPhone,
        brideSide: emptyTeam(), groomSide: emptyTeam(), quotedPrice: null,
        photosDelivered: false, videosDelivered: false, notes: '', createdAt: now, updatedAt: now,
      });
    }
    tx.create(requestRef, { uid: ctx.uid, weddingId: weddingRef.id, fingerprint, createdAt: now });
    return { weddingId: weddingRef.id };
  });
}, { schema: weddingInquirySchema, requireRole: 'customer' });
