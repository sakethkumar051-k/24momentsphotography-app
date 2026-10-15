import { adminDb } from './firebase-admin';
import { verifyCaller, type FnContext } from './api-fn';

/**
 * Who may open an invoice or receipt PDF. Admin web uses the session cookie;
 * the customer app sends a Bearer ID token. Role is resolved from the users
 * doc when the token has no custom claim.
 */
export async function authorizeDocumentViewer(): Promise<FnContext | null> {
  const ctx = await verifyCaller();
  if (!ctx) return null;
  const snap = await adminDb.collection('users').doc(ctx.uid).get();
  if (snap.data()?.isActive === false) return null;
  ctx.role = (snap.exists ? snap.data()?.role : ctx.role) as string | null;
  return ctx;
}

export async function customerOwnsParent(
  uid: string,
  parentType: 'booking' | 'wedding',
  parentId: string,
): Promise<boolean> {
  const col = parentType === 'booking' ? 'bookings' : 'weddings';
  const snap = await adminDb.collection(col).doc(parentId).get();
  if (!snap.exists) return false;
  return String(snap.data()?.customerId || '') === uid;
}
