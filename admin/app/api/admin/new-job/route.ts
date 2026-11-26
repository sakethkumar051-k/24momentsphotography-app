import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { verifyAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/firebase-admin';
import { newJobSchema, jobDefaults } from '@/lib/new-job';
import { isSameRequestOrigin } from '@/lib/request-origin';

export const dynamic = 'force-dynamic';
export async function GET() {
  if (!(await verifyAdmin())) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  try {
    const snapshot = await adminDb.collection('users').where('role', '==', 'customer').limit(1000).get();
    const customers = snapshot.docs.filter(doc => doc.data().isActive !== false).map(doc => ({ id: doc.id, name: doc.data().name || '', phone: doc.data().phone || '' }));
    return NextResponse.json({ customers });
  } catch {
    return NextResponse.json({ error: 'Could not load customers. Please try again.' }, { status: 500 });
  }
}
export async function POST(request: NextRequest) {
  const admin = await verifyAdmin();
  if (!admin) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  // Reject cross-origin browser submissions; normal requests are same-origin.
  if (!isSameRequestOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const parsed = newJobSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const input = parsed.data;
  try {
    let customerId = input.customerId;
    let customerName = input.customerName, customerPhone = input.customerPhone;
    if (customerId) {
      const customer = await adminDb.collection('users').doc(customerId).get();
      if (!customer.exists || customer.data()?.role !== 'customer' || customer.data()?.isActive === false) return NextResponse.json({ error: 'Choose an active customer.' }, { status: 400 });
      customerName = customer.data()!.name;
      customerPhone = customer.data()!.phone;
    } else {
      const normalized = input.customerPhone.replace(/^\+91/, '');
      const matches = await adminDb.collection('users').where('phone', 'in', [normalized, `+91${normalized}`]).limit(20).get();
      const match = matches.docs.find(doc => doc.data().role === 'customer');
      if (match) {
        if (match.data().isActive === false) return NextResponse.json({ error: 'This customer is inactive. Choose another customer or update their profile.' }, { status: 400 });
        customerId = match.id;
        customerName = match.data().name;
        customerPhone = match.data().phone;
      } else customerId = `walkin_${createHash('sha256').update(normalized).digest('hex').slice(0, 24)}`;
    }
    const customerRef = adminDb.collection('users').doc(customerId!);
    const collection = input.kind === 'wedding' ? 'weddings' : 'bookings';
    const ref = adminDb.collection(collection).doc(input.requestId);
    const requestRef = adminDb.collection('adminJobRequests').doc(input.requestId);
    const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    await adminDb.runTransaction(async tx => {
      const savedRequest = await tx.get(requestRef);
      if (savedRequest.exists) {
        if (savedRequest.data()?.adminUid !== admin.uid || savedRequest.data()?.fingerprint !== fingerprint) throw new Error('request-conflict');
        return;
      }
      const existing = await tx.get(ref);
      if (existing.exists) throw new Error('request-conflict');
      const customer = await tx.get(customerRef);
      if (customer.exists && (customer.data()?.role !== 'customer' || customer.data()?.isActive === false)) throw new Error('customer-unavailable');
      const now = FieldValue.serverTimestamp();
      if (!customer.exists) tx.create(customerRef, { uid: customerRef.id, name: customerName, phone: customerPhone, email: '', role: 'customer', isActive: true, source: 'studio_walkin', fcmToken: null, profilePhotoUrl: null, createdAt: now, updatedAt: now });
      // If another request already created the walk-in profile, reuse its details.
      const name = customer.data()?.name || customerName;
      const phone = customer.data()?.phone || customerPhone;
      tx.create(requestRef, { adminUid: admin.uid, fingerprint, kind: input.kind, jobId: ref.id, createdAt: now });
      tx.create(ref, {
        ...jobDefaults({ ...input, customerName: name, customerPhone: phone }),
        customerId: customerRef.id,
        [input.kind === 'wedding' ? 'weddingDate' : 'eventDate']: Timestamp.fromDate(new Date(`${input.date}T${input.kind === 'booking' && input.time ? input.time : '12:00'}:00+05:30`)),
        ...(input.kind === 'booking' ? { eventTimeSet: Boolean(input.time) } : {}),
        source: 'admin', createdByAdminId: admin.uid, createdAt: now, updatedAt: now,
      });
    });
    return NextResponse.json({ id: ref.id, href: `/${collection}?open=${ref.id}` });
  } catch (error) {
    if (error instanceof Error && error.message === 'request-conflict') return NextResponse.json({ error: 'This booking was already saved with different details. Open Bookings or Weddings to check it before adding another.' }, { status: 409 });
    return NextResponse.json({ error: 'Could not save the booking. Please try again. Retrying will not create a duplicate.' }, { status: 500 });
  }
}
