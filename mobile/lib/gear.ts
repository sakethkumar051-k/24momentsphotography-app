import { collection, doc, getDocs, query, runTransaction, serverTimestamp, where, type Firestore } from 'firebase/firestore';

export async function checkOutGear(db: Firestore, assetId: string, details: {
  checkedOutByUid: string; checkedOutByName: string; notes: string;
}) {
  const assetRef = doc(db, 'gearAssets', assetId);
  const checkoutRef = doc(collection(db, 'gearCheckouts'));
  await runTransaction(db, async tx => {
    const asset = await tx.get(assetRef);
    if (!asset.exists()) throw new Error('This equipment is no longer available.');
    const data = asset.data();
    if (data.status && data.status !== 'in_studio') throw new Error('This equipment is already checked out. Refresh to see its current status.');
    tx.set(checkoutRef, {
      ...details, assetId, assetName: data.name, assetKind: data.kind,
      parentType: 'booking', parentId: details.notes, bookingId: details.notes,
      weddingId: null, weddingEventId: null, status: 'out',
      checkedOutAt: serverTimestamp(), returnedAt: null, returnedByUid: null,
    });
    tx.update(assetRef, { status: 'checked_out', activeCheckoutId: checkoutRef.id, updatedAt: serverTimestamp() });
  });
}

export async function returnGear(db: Firestore, assetId: string, actorUid: string) {
  // Older assets have no activeCheckoutId; retain their existing ledger entries.
  const legacy = await getDocs(query(collection(db, 'gearCheckouts'), where('assetId', '==', assetId)));
  const assetRef = doc(db, 'gearAssets', assetId);
  await runTransaction(db, async tx => {
    const asset = await tx.get(assetRef);
    if (!asset.exists()) throw new Error('This equipment is no longer available.');
    if (asset.data().status === 'in_studio') return;
    const activeId = asset.data().activeCheckoutId;
    const refs = activeId ? [doc(db, 'gearCheckouts', activeId)] : legacy.docs.filter(d => d.data().status === 'out').map(d => d.ref);
    if (!refs.length) throw new Error('No open checkout was found. Review this equipment on the studio dashboard before returning it.');
    const records = await Promise.all(refs.map(ref => tx.get(ref)));
    for (const record of records) {
      if (!record.exists() || record.data().assetId !== assetId || record.data().status !== 'out') throw new Error('The checkout changed. Refresh and try again.');
    }
    for (const record of records) tx.update(record.ref, { status: 'returned', returnedAt: serverTimestamp(), returnedByUid: actorUid });
    tx.update(assetRef, { status: 'in_studio', activeCheckoutId: null, updatedAt: serverTimestamp() });
  });
}
