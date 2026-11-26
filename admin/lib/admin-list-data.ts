import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/serialize-firestore';
import { mapAdminDocs } from '@/lib/admin-finance-data';

const CREW_ROLES = [
  'team_lead',
  'photographer',
  'videographer',
  'editor',
] as const;

async function orderedCollection(
  name: string,
  orderField: string,
  limitN: number,
) {
  try {
    return await adminDb
      .collection(name)
      .orderBy(orderField, 'desc')
      .limit(limitN)
      .get();
  } catch {
    return adminDb.collection(name).limit(limitN).get();
  }
}

export async function loadBookings(limitN = 500) {
  const snap = await orderedCollection('bookings', 'createdAt', limitN);
  return mapAdminDocs(snap);
}

export async function loadWeddings(limitN = 500) {
  const snap = await orderedCollection('weddings', 'createdAt', limitN);
  return mapAdminDocs(snap);
}

export async function loadInstallments() {
  const snap = await adminDb.collection('installments').limit(5000).get();
  return mapAdminDocs(snap);
}

export async function loadWeddingEvents() {
  const snap = await adminDb.collectionGroup('events').limit(800).get();
  return snap.docs.map((d) => {
    const data = serializeFirestoreData(d.data() as Record<string, unknown>);
    const weddingId = String(data.weddingId || d.ref.parent.parent?.id || '');
    return { id: d.id, weddingId, ...data };
  });
}

export async function loadDashboardSnapshot() {
  const [bookings, weddings, installments, events] = await Promise.all([
    loadBookings(),
    loadWeddings(),
    loadInstallments(),
    loadWeddingEvents(),
  ]);
  return { bookings, weddings, installments, events };
}

export async function loadWorkAssignments() {
  try {
    return mapAdminDocs(
      await adminDb
        .collection('workAssignments')
        .orderBy('workDate', 'desc')
        .limit(2000)
        .get(),
    );
  } catch {
    return mapAdminDocs(
      await adminDb.collection('workAssignments').limit(2000).get(),
    );
  }
}

export async function loadScheduleSnapshot() {
  const [bookings, events, assignments] = await Promise.all([
    loadBookings(500),
    loadWeddingEvents(),
    loadWorkAssignments(),
  ]);
  return { bookings, events, assignments };
}

export async function loadCrew() {
  const [userSnap, bookingSnap] = await Promise.all([
    adminDb.collection('users').where('role', 'in', [...CREW_ROLES]).get(),
    adminDb.collection('bookings').select('assignedPhotographerId').get(),
  ]);
  const counts = new Map<string, number>();
  for (const d of bookingSnap.docs) {
    const id = d.data().assignedPhotographerId;
    if (typeof id === 'string' && id) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return mapAdminDocs(userSnap).map((row) => ({
    uid: row.id,
    name: row.name ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
    role: row.role,
    capabilities: Array.isArray(row.capabilities) ? row.capabilities.filter((r: unknown) => typeof r === 'string' && (CREW_ROLES as readonly string[]).includes(r)) : [],
    isActive: row.isActive !== false,
    createdAt: row.createdAt ?? null,
    bookingCount: counts.get(row.id) ?? 0,
  }));
}

export async function setCrewActive(uid: string, isActive: boolean) {
  await adminDb.collection('users').doc(uid).update({
    isActive,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export async function loadStorageRecords() {
  const snap = await orderedCollection('storageRecords', 'createdAt', 500);
  return mapAdminDocs(snap);
}

export async function loadStoragePage() {
  const [records, bookings] = await Promise.all([
    loadStorageRecords(),
    loadBookings(500),
  ]);
  return { records, bookings };
}

export async function saveStorageRecord(
  payload: Record<string, unknown>,
  opts: { id?: string; adminUid: string },
) {
  const fields = {
    bookingId: String(payload.bookingId ?? '') || null,
    bookingRef: String(payload.bookingRef ?? ''),
    diskName: String(payload.diskName ?? ''),
    driveNumber: String(payload.driveNumber ?? ''),
    physicalLocation: String(payload.physicalLocation ?? ''),
    folderPath: String(payload.folderPath ?? ''),
    notes: String(payload.notes ?? ''),
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (opts.id) {
    await adminDb.collection('storageRecords').doc(opts.id).update(fields);
    return opts.id;
  }
  const ref = await adminDb.collection('storageRecords').add({
    ...fields,
    createdByAdminId: opts.adminUid,
    createdAt: FieldValue.serverTimestamp(),
  });
  return ref.id;
}

export async function loadGear() {
  let assetSnap;
  try {
    assetSnap = await adminDb.collection('gearAssets').orderBy('name').get();
  } catch {
    assetSnap = await adminDb.collection('gearAssets').get();
  }
  let checkoutSnap;
  try {
    checkoutSnap = await adminDb
      .collection('gearCheckouts')
      .orderBy('checkedOutAt', 'desc')
      .limit(200)
      .get();
  } catch {
    checkoutSnap = await adminDb.collection('gearCheckouts').limit(200).get();
  }
  const checkouts = mapAdminDocs(checkoutSnap) as Array<Record<string, unknown>>;
  return {
    assets: mapAdminDocs(assetSnap),
    checkouts: await withCheckoutJobNames(checkouts),
  };
}

/** Adds an owner-readable job name so the gear log never shows raw document IDs. */
async function withCheckoutJobNames(checkouts: Array<Record<string, unknown>>) {
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const refs = new Map<string, FirebaseFirestore.DocumentReference>();
  for (const c of checkouts) {
    const bookingId = str(c.bookingId) ?? (c.parentType === 'booking' ? str(c.parentId) : null);
    const weddingId = str(c.weddingId);
    const eventId = str(c.weddingEventId);
    if (c.parentType === 'booking' && bookingId) refs.set(`b:${bookingId}`, adminDb.collection('bookings').doc(bookingId));
    if (c.parentType !== 'booking' && weddingId) {
      refs.set(`w:${weddingId}`, adminDb.collection('weddings').doc(weddingId));
      if (eventId) refs.set(`e:${weddingId}:${eventId}`, adminDb.collection('weddings').doc(weddingId).collection('events').doc(eventId));
    }
  }
  const keys = Array.from(refs.keys());
  const snaps = keys.length ? await adminDb.getAll(...keys.map(k => refs.get(k)!)).catch(() => []) : [];
  const data = new Map(keys.map((k, i) => [k, snaps[i]?.exists ? snaps[i].data() ?? {} : null]));
  const words = (v: unknown) => { const t = String(v ?? '').replace(/[_-]+/g, ' ').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ''; };
  return checkouts.map(c => {
    if (c.parentType === 'booking') {
      const b = data.get(`b:${str(c.bookingId) ?? str(c.parentId)}`);
      return { ...c, parentName: b ? [b.customerName || 'Customer', b.serviceType ? words(b.serviceType) : 'Booking'].join(' · ') : 'Booking' };
    }
    const w = data.get(`w:${str(c.weddingId)}`);
    const e = data.get(`e:${str(c.weddingId)}:${str(c.weddingEventId)}`);
    const couple = w ? (w.customerName || w.coupleName || [w.brideName, w.groomName].filter(Boolean).join(' & ') || 'Wedding') : 'Wedding';
    const fn = e ? (e.customLabel || words(e.eventType) || 'Function') : 'Function';
    return { ...c, parentName: `${couple} · ${fn}` };
  });
}
