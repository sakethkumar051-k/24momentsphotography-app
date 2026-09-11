import { adminDb } from './firebase-admin';
import { shortId } from './utils';
import type { DocumentData, PaymentEntry, StudioIdentity } from './pdf-documents';

const DEFAULT_STUDIO: StudioIdentity = {
  name: '24 Moments',
  phone: '',
  addressLine: '',
  gstin: '',
  invoicePrefix: 'TM',
};

const METHOD_LABELS: Record<string, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank_transfer: 'Bank transfer',
  cheque: 'Cheque',
  card_machine: 'Card machine',
};

function toDate(value: unknown): Date | null {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  return null;
}

async function loadStudio(): Promise<StudioIdentity> {
  const snap = await adminDb.collection('settings').doc('studio').get();
  if (!snap.exists) return DEFAULT_STUDIO;
  const raw = snap.data() as Partial<StudioIdentity>;
  return {
    name: raw.name || DEFAULT_STUDIO.name,
    phone: raw.phone || '',
    addressLine: raw.addressLine || '',
    gstin: raw.gstin || '',
    invoicePrefix: raw.invoicePrefix || DEFAULT_STUDIO.invoicePrefix,
  };
}

/**
 * Assembles everything a cash receipt needs from the booking/wedding,
 * its installments and the server-written `payments` audit records.
 */
export async function loadDocumentData(
  parentType: 'booking' | 'wedding',
  parentId: string,
): Promise<DocumentData | null> {
  const collectionName = parentType === 'booking' ? 'bookings' : 'weddings';
  const [studio, parentSnap] = await Promise.all([
    loadStudio(),
    adminDb.collection(collectionName).doc(parentId).get(),
  ]);
  if (!parentSnap.exists) return null;
  const parent = parentSnap.data()!;

  const [installmentsSnap, paymentsSnap] = await Promise.all([
    adminDb
      .collection('installments')
      .where(parentType === 'booking' ? 'bookingId' : 'weddingId', '==', parentId)
      .get(),
    adminDb
      .collection('payments')
      .where(parentType === 'booking' ? 'bookingId' : 'weddingId', '==', parentId)
      .get(),
  ]);

  const payments: PaymentEntry[] = [];

  // The advance is stamped on the parent document rather than only in
  // `payments`, so read it from there to stay correct for older records.
  if (parent.advance?.status === 'paid') {
    payments.push({
      label: 'Advance / booking amount',
      method:
        METHOD_LABELS[parent.advance.offlineMethod as string] ?? 'Online',
      reference:
        (parent.advance.offlineReference as string) ||
        (parent.advance.razorpayPaymentId as string) ||
        '',
      paidAt: toDate(parent.advance.paidAt),
      amountPaise:
        (parent.advance.paidAmount as number) ??
        (parent.advance.amount as number) ??
        0,
    });
  }

  installmentsSnap.docs
    .map((d) => d.data())
    .filter((inst) => inst.status === 'paid')
    .sort(
      (a, b) => (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0),
    )
    .forEach((inst) => {
      payments.push({
        label: `Part payment ${inst.installmentNumber ?? ''}`.trim(),
        method: METHOD_LABELS[inst.offlineMethod as string] ?? 'Online',
        reference:
          (inst.offlineReference as string) ||
          (inst.razorpayPaymentId as string) ||
          '',
        paidAt: toDate(inst.paidAt),
        amountPaise: (inst.amount as number) ?? 0,
      });
    });

  // Any remaining paid `payments` record that isn't the advance or an
  // installment — the legacy single balance payment, mostly.
  paymentsSnap.docs
    .map((d) => d.data())
    .filter(
      (p) =>
        p.status === 'paid' &&
        p.target !== 'advance' &&
        p.target !== 'installment' &&
        !p.installmentId,
    )
    .forEach((p) => {
      payments.push({
        label: 'Balance payment',
        method: METHOD_LABELS[p.offlineMethod as string] ?? 'Online',
        reference:
          (p.offlineReference as string) || (p.razorpayPaymentId as string) || '',
        paidAt: toDate(p.paidAt),
        amountPaise: (p.amount as number) ?? 0,
      });
    });

  const lineItems = Array.isArray(parent.quotation?.lineItems)
    ? (parent.quotation.lineItems as { label: string; amount: number }[]).map(
        (li) => ({ label: li.label, amountPaise: li.amount }),
      )
    : [];

  const eventDate =
    toDate(parent.weddingDate) ?? toDate(parent.eventDate) ?? null;

  const subject =
    parentType === 'wedding'
      ? `Wedding — ${parent.brideName ?? ''} & ${parent.groomName ?? ''}`.trim()
      : `${String(parent.serviceType ?? 'Photography')
          .replace(/_/g, ' ')
          .replace(/^\w/, (c) => c.toUpperCase())} session`;

  const issuedOn = new Date();

  return {
    studio,
    documentNumber: `${studio.invoicePrefix}-${issuedOn.getFullYear()}-${shortId(parentId)}`,
    issuedOn,
    customerName: (parent.customerName as string) ?? 'Customer',
    customerPhone: (parent.customerPhone as string) ?? '',
    subject,
    eventDateLabel: eventDate
      ? eventDate.toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : 'To be confirmed',
    lineItems,
    totalPaise:
      (parent.quotation?.totalAmount as number) ??
      (parent.price as number) ??
      0,
    payments,
  };
}
