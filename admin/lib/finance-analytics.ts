/**
 * Pure finance analytics. All money is integer paise.
 * Period metrics filter by paidAt / issuedOn / createdAt.
 * AR aging is a snapshot of what is still owed today.
 */

import {
  contractTotalPaise,
  computeReceived,
  computeOutstanding,
} from './payment-math';

export const AGING_KEYS = ['current', '1-30', '31-60', '61-90', '90+'] as const;
export type AgingKey = (typeof AGING_KEYS)[number];

export const AGING_LABELS: Record<AgingKey, string> = {
  current: 'Not yet due',
  '1-30': '1–30 days',
  '31-60': '31–60 days',
  '61-90': '61–90 days',
  '90+': '90+ days',
};

export interface LooseTs {
  toDate?: () => Date;
}

export interface LooseAdvance {
  status?: string | null;
  paidAmount?: number | null;
  amount?: number | null;
  requestedAt?: LooseTs | null;
  paidAt?: LooseTs | null;
  offlineMethod?: string | null;
}

export interface LooseQuotation {
  status?: string | null;
  totalAmount?: number | null;
}

export interface LooseJob {
  id: string;
  kind: 'booking' | 'wedding';
  status?: string | null;
  paymentStatus?: string | null;
  customerName?: string | null;
  serviceType?: string | null;
  assignedPhotographerId?: string | null;
  assignedPhotographerName?: string | null;
  price?: number | null;
  quotation?: LooseQuotation | null;
  advance?: LooseAdvance | null;
  eventDate?: LooseTs | null;
  weddingDate?: LooseTs | null;
  createdAt?: LooseTs | null;
}

export interface LooseInstallment {
  id: string;
  bookingId?: string | null;
  weddingId?: string | null;
  amount?: number | null;
  status?: string | null;
  dueDate?: LooseTs | null;
  paidAt?: LooseTs | null;
  offlineMethod?: string | null;
}

export interface LoosePayment {
  id: string;
  amount?: number | null;
  status?: string | null;
  source?: string | null;
  offlineMethod?: string | null;
  gateway?: string | null;
  target?: string | null;
  paidAt?: LooseTs | null;
  createdAt?: LooseTs | null;
}

export interface LooseInvoice {
  id: string;
  invoiceNumber?: string | null;
  issuedOn?: LooseTs | null;
  client?: { name?: string | null } | null;
  baseSubtotalPaise?: number | null;
  gstPaise?: number | null;
  cgstPaise?: number | null;
  sgstPaise?: number | null;
  igstPaise?: number | null;
  grandTotalPaise?: number | null;
  paymentStatus?: string | null;
  supplyType?: string | null;
  taxMode?: string | null;
}

export function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'object' && value) {
    const rec = value as {
      toDate?: () => Date;
      seconds?: number;
      nanoseconds?: number;
      _seconds?: number;
      _nanoseconds?: number;
    };
    if (typeof rec.toDate === 'function') {
      try {
        const d = rec.toDate();
        return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
      } catch {
        return null;
      }
    }
    const seconds = rec.seconds ?? rec._seconds;
    if (typeof seconds === 'number') {
      const nanos = rec.nanoseconds ?? rec._nanoseconds ?? 0;
      const d = new Date(seconds * 1000 + Math.floor(nanos / 1e6));
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  return null;
}

export function inRange(when: Date | null, startMs: number, endMs: number): boolean {
  if (!when) return false;
  const t = when.getTime();
  return t >= startMs && t < endMs;
}

export function monthKey(when: Date): string {
  return `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}`;
}

export function agingKeyFromDays(daysOverdue: number): AgingKey {
  if (daysOverdue <= 0) return 'current';
  if (daysOverdue <= 30) return '1-30';
  if (daysOverdue <= 60) return '31-60';
  if (daysOverdue <= 90) return '61-90';
  return '90+';
}

const CLOSED = new Set(['cancelled', 'declined']);

export function parentKey(inst: LooseInstallment): string | null {
  if (inst.bookingId) return `booking:${inst.bookingId}`;
  if (inst.weddingId) return `wedding:${inst.weddingId}`;
  return null;
}

export function groupInstallments(
  installments: LooseInstallment[],
): Map<string, LooseInstallment[]> {
  const map = new Map<string, LooseInstallment[]>();
  for (const inst of installments) {
    const key = parentKey(inst);
    if (!key) continue;
    const list = map.get(key) ?? [];
    list.push(inst);
    map.set(key, list);
  }
  return map;
}

function jobAnchor(
  job: LooseJob,
  unpaid: LooseInstallment[],
  now: Date,
): Date {
  const dated = unpaid
    .map((i) => toDate(i.dueDate))
    .filter((d): d is Date => !!d)
    .sort((a, b) => a.getTime() - b.getTime());
  if (dated[0]) return dated[0];
  const event = toDate(job.eventDate) ?? toDate(job.weddingDate);
  if (event && event.getTime() <= now.getTime()) return event;
  const requested = toDate(job.advance?.requestedAt);
  if (requested) return requested;
  return toDate(job.createdAt) ?? now;
}

export interface ArRow {
  id: string;
  kind: 'booking' | 'wedding';
  name: string;
  totalPaise: number;
  receivedPaise: number;
  outstandingPaise: number;
  aging: AgingKey;
  daysOverdue: number;
  dueOn: Date;
}

export function buildArLedger(
  jobs: LooseJob[],
  byParent: Map<string, LooseInstallment[]>,
  now = new Date(),
): ArRow[] {
  const rows: ArRow[] = [];
  for (const job of jobs) {
    if (CLOSED.has(job.status ?? '')) continue;
    const inst = byParent.get(`${job.kind}:${job.id}`) ?? [];
    const totalPaise = contractTotalPaise(job);
    if (totalPaise <= 0) continue;
    const receivedPaise = computeReceived({
      advance: job.advance,
      installments: inst,
    });
    let outstandingPaise = computeOutstanding({
      totalPaise,
      advance: job.advance,
      installments: inst,
    });
    if (job.kind === 'booking' && job.paymentStatus === 'paid') {
      outstandingPaise = 0;
    }
    if (outstandingPaise <= 0) continue;
    const unpaid = inst.filter((i) => i.status !== 'paid');
    const dueOn = jobAnchor(job, unpaid, now);
    const daysOverdue = Math.floor(
      (now.getTime() - dueOn.getTime()) / 86_400_000,
    );
    rows.push({
      id: job.id,
      kind: job.kind,
      name: job.customerName || (job.kind === 'wedding' ? 'Wedding' : 'Booking'),
      totalPaise,
      receivedPaise,
      outstandingPaise,
      aging: agingKeyFromDays(daysOverdue),
      daysOverdue,
      dueOn,
    });
  }
  return rows.sort((a, b) => b.outstandingPaise - a.outstandingPaise);
}

export function agingTotals(rows: ArRow[]): Record<AgingKey, number> {
  const acc: Record<AgingKey, number> = {
    current: 0,
    '1-30': 0,
    '31-60': 0,
    '61-90': 0,
    '90+': 0,
  };
  for (const r of rows) acc[r.aging] += r.outstandingPaise;
  return acc;
}

export interface GstSummary {
  count: number;
  basePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  gstPaise: number;
  grandPaise: number;
  intraCount: number;
  interCount: number;
  unpaidPaise: number;
  paidPaise: number;
}

export function summarizeGst(invoices: LooseInvoice[]): GstSummary {
  const s: GstSummary = {
    count: 0,
    basePaise: 0,
    cgstPaise: 0,
    sgstPaise: 0,
    igstPaise: 0,
    gstPaise: 0,
    grandPaise: 0,
    intraCount: 0,
    interCount: 0,
    unpaidPaise: 0,
    paidPaise: 0,
  };
  for (const inv of invoices) {
    s.count += 1;
    s.basePaise += inv.baseSubtotalPaise ?? 0;
    s.cgstPaise += inv.cgstPaise ?? 0;
    s.sgstPaise += inv.sgstPaise ?? 0;
    s.igstPaise += inv.igstPaise ?? 0;
    s.gstPaise += inv.gstPaise ?? 0;
    s.grandPaise += inv.grandTotalPaise ?? 0;
    if (inv.supplyType === 'inter') s.interCount += 1;
    else s.intraCount += 1;
    const grand = inv.grandTotalPaise ?? 0;
    if (inv.paymentStatus === 'paid') s.paidPaise += grand;
    else s.unpaidPaise += grand;
  }
  return s;
}

export function paymentMethodLabel(p: LoosePayment, advance?: LooseAdvance | null): string {
  const offline = p.offlineMethod || advance?.offlineMethod;
  if (offline) {
    const labels: Record<string, string> = {
      cash: 'Cash',
      upi: 'UPI',
      bank_transfer: 'Bank transfer',
      cheque: 'Cheque',
      card_machine: 'Card machine',
    };
    return labels[offline] ?? offline;
  }
  if (p.source === 'offline') return 'Cash / offline';
  if (p.gateway === 'payu' || p.source === 'payu') return 'PayU';
  if (p.gateway === 'razorpay' || p.source === 'razorpay') return 'Razorpay';
  if (p.gateway === 'test' || p.source === 'test') return 'Test gateway';
  return 'Online';
}

export interface MethodSlice {
  name: string;
  paise: number;
}

export function methodMix(payments: LoosePayment[]): MethodSlice[] {
  const map = new Map<string, number>();
  for (const p of payments) {
    if (p.status !== 'paid') continue;
    const amt = p.amount ?? 0;
    if (amt <= 0) continue;
    const name = paymentMethodLabel(p);
    map.set(name, (map.get(name) ?? 0) + amt);
  }
  return Array.from(map.entries())
    .map(([name, paise]) => ({ name, paise }))
    .sort((a, b) => b.paise - a.paise);
}

export interface DueRow {
  id: string;
  parentKind: 'booking' | 'wedding';
  parentId: string;
  amountPaise: number;
  dueDate: Date;
  status: string;
  overdue: boolean;
}

export function upcomingDues(
  installments: LooseInstallment[],
  now = new Date(),
  horizonDays = 60,
): DueRow[] {
  const horizon = now.getTime() + horizonDays * 86_400_000;
  const rows: DueRow[] = [];
  for (const inst of installments) {
    if (inst.status === 'paid') continue;
    const due = toDate(inst.dueDate);
    if (!due) continue;
    const t = due.getTime();
    if (t > horizon) continue;
    const parentId = inst.bookingId || inst.weddingId;
    if (!parentId) continue;
    rows.push({
      id: inst.id,
      parentKind: inst.bookingId ? 'booking' : 'wedding',
      parentId,
      amountPaise: inst.amount ?? 0,
      dueDate: due,
      status: inst.status ?? 'pending',
      overdue: t < now.getTime(),
    });
  }
  return rows.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
}

export interface FunnelStep {
  key: string;
  label: string;
  count: number;
}

export function weddingFunnel(weddings: LooseJob[]): FunnelStep[] {
  const n = (status: string | string[]) =>
    weddings.filter((w) =>
      Array.isArray(status) ? status.includes(w.status ?? '') : w.status === status,
    ).length;
  return [
    { key: 'inquiry', label: 'Inquiry', count: n('inquiry') },
    { key: 'quoted', label: 'Quoted', count: n('quotation_sent') },
    { key: 'accepted', label: 'Accepted', count: n('quotation_accepted') },
    { key: 'advance', label: 'Advance due', count: n('advance_pending') },
    { key: 'active', label: 'Active', count: n('active') },
    {
      key: 'done',
      label: 'Delivered',
      count: n(['completed', 'delivered']),
    },
  ];
}

export function bookingFunnel(bookings: LooseJob[]): FunnelStep[] {
  const n = (status: string | string[]) =>
    bookings.filter((b) =>
      Array.isArray(status) ? status.includes(b.status ?? '') : b.status === status,
    ).length;
  return [
    { key: 'pending', label: 'Pending', count: n('pending') },
    { key: 'confirmed', label: 'Confirmed', count: n('confirmed') },
    { key: 'live', label: 'In progress', count: n('in_progress') },
    { key: 'done', label: 'Completed', count: n(['completed', 'delivered']) },
  ];
}

export function rate(num: number, den: number): number | null {
  if (den <= 0) return null;
  return Math.round((num / den) * 100);
}
