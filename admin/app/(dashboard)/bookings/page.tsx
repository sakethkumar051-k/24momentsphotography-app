'use client';

import LoadError from '@/components/studio/LoadError';
import { calendarDaysUntil } from '@/lib/calendar-days';
import QuotePreview from '@/components/QuotePreview';
import { StorageRecordPanel } from '@/components/StorageRecordPanel';
import ShootRequirements from '@/components/ShootRequirements';
import { SHOOT_LABELS, requirementsSummary, type ServiceRequirements, type CoverageSide } from '@/lib/shoot-catalogue';
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  doc,
  getDoc,
  updateDoc,
  where,
  onSnapshot,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { callFn } from '@/lib/call-fn';
import { humanize } from '@/lib/labels';
import { clientDb } from '@/lib/firebase-client';
import { adminGet } from '@/lib/admin-fetch';
import { reviveTimestamps } from '@/lib/revive-timestamps';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';
import {
  computeReceived,
  contractTotalPaise,
  advancePaidPaise,
} from '@/lib/payment-math';
import {
  formatDate,
  formatDateTime,
  shortId,
  bookingStatusColor,
  paymentStatusColor,
  rupeesToPaise,
  paiseToRupees,
  cn,
} from '@/lib/utils';
import type {
  BookingStatus,
  PaymentStatus,
  ServiceType,
  QuotationStatus,
  AdvanceStatus,
  BookingQuotationLineItem,
  Progress,
} from '@/types';
import { PROGRESS_STAGE_ORDER } from '@/types';
import { StageStepper } from '@/components/StageStepper';
import { WorkAssignmentsPanel } from '@/components/WorkAssignmentsPanel';
import { LifecycleStepper } from '@/components/LifecycleStepper';
import { BookingInstallmentsPanel } from '@/components/BookingInstallmentsPanel';
import RecordPaymentDialog from '@/components/RecordPaymentDialog';
import RecordCashButton from '@/components/RecordCashButton';
import DeleteRecordButton from '@/components/DeleteRecordButton';
import BookingDeliveryPanel from '@/components/BookingDeliveryPanel';
import AdminTopbar from '@/components/ui/AdminTopbar';
import {
  Search,
  X,
  Eye,
  IndianRupee,
  Send,
  ImagePlus,
  ChevronDown,
  MessageSquare,
  SendHorizonal,
  Phone,
  MapPin,
  Calendar,
  Clock,
  FileText,
  Camera,
  Loader2,
  CheckCircle2,
  AlertCircle,
  HardDrive,
  ClipboardList,
  User,
  Tag,
  Plus,
  Trash2,
  FileSignature,
  Wallet,
  Lock,
  Unlock,
  Users as UsersIcon,
} from 'lucide-react';

// ─── Types ──────────────────────────────────────────────────
interface BookingRow {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  serviceType: ServiceType;
  cameraCount?: number;
  customLabel?: string | null;
  serviceRequirements?: ServiceRequirements;
  coverageSide?: CoverageSide;
  eventDate: { toDate: () => Date };
  eventLocation: string;
  specialRequests: string;
  notes: string;
  status: BookingStatus;
  assignedPhotographerId: string | null;
  assignedPhotographerName: string | null;
  price: number | null;
  paymentStatus: PaymentStatus;
  paymentOrderId: string | null;
  paymentId: string | null;
  quotation?: {
    status: QuotationStatus;
    totalAmount: number | null;
    lineItems?: BookingQuotationLineItem[];
    notes: string;
    version: number;
    sentAt: { toDate: () => Date } | null;
    acceptedAt: { toDate: () => Date } | null;
  };
  advance?: {
    status: AdvanceStatus;
    percentage: number | null;
    amount: number | null;
    paidAmount: number | null;
    razorpayOrderId: string | null;
    razorpayPaymentId: string | null;
    requestedAt: { toDate: () => Date } | null;
    paidAt: { toDate: () => Date } | null;
  };
  totalInstallments?: number;
  paidInstallmentsCount?: number;
  progress?: Progress;
  album?: {
    stage: string;
    history?: Array<{ stage: string; at: { toDate?: () => Date }; byUid: string }>;
    updatedAt?: { toDate?: () => Date } | null;
    trackingNumber?: string | null;
  };
  diskDelivery?: {
    stage: string;
    history?: Array<{ stage: string; at: { toDate?: () => Date }; byUid: string }>;
    updatedAt?: { toDate?: () => Date } | null;
    trackingNumber?: string | null;
  };
  deliveryStatus: string;
  adminNotes: string;
  declineReason?: string | null;
  createdAt: { toDate: () => Date };
  updatedAt: { toDate: () => Date };
}

interface Photographer {
  uid: string;
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
}

interface Message {
  id: string;
  senderId: string;
  senderRole: string;
  senderName: string;
  text: string;
  sentAt: { toDate: () => Date };
}

interface WorkLog {
  id: string;
  bookingId: string;
  photographerId: string;
  hoursWorked: number;
  gpsLog: Array<{ lat: number; lng: number }>;
  notes: string;
  submittedAt: { toDate: () => Date };
}

// ─── Currency Formatter ─────────────────────────────────────
const formatRupees = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    // Show paise as two digits (₹42,500.50), never one (₹42,500.5).
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);

// ─── Visual helpers (design-aligned tones, avatars) ──────────
function bookingTone(status: BookingStatus): { bg: string; fg: string } {
  switch (status) {
    case 'in_progress':
      return { bg: 'rgba(201,168,76,0.12)', fg: '#C9A84C' };
    case 'confirmed':
      return { bg: 'rgba(62,157,124,0.12)', fg: '#65B998' };
    case 'completed':
      return { bg: 'rgba(122,168,232,0.12)', fg: '#8DB7EE' };
    case 'delivered':
      return { bg: 'rgba(156,123,196,0.12)', fg: '#B194D4' };
    case 'declined':
    case 'cancelled':
      return { bg: 'rgba(201,90,79,0.10)', fg: '#E38178' };
    case 'pending':
    default:
      return { bg: 'rgba(255,255,255,0.05)', fg: '#A1A1AC' };
  }
}

/** Human-friendly status names — raw enums read like machine output. */
const BOOKING_STATUS_LABELS: Record<string, string> = {
  pending: 'New request',
  confirmed: 'Confirmed',
  in_progress: 'Shoot in progress',
  completed: 'Shot · delivery pending',
  delivered: 'Delivered',
  declined: 'Declined',
  cancelled: 'Cancelled',
};
function statusLabel(status: BookingStatus): string {
  return BOOKING_STATUS_LABELS[status] ?? String(status).replace(/_/g, ' ');
}

/** The only manual status moves that make sense from each state. Accept/decline
 *  of a new request has its own buttons, and quote/advance steps move by themselves. */
const MANUAL_STATUS_MOVES: Record<string, BookingStatus[]> = {
  pending: ['pending', 'cancelled'],
  confirmed: ['confirmed', 'in_progress', 'cancelled'],
  in_progress: ['in_progress', 'completed', 'cancelled'],
  completed: ['completed', 'in_progress', 'delivered'],
  delivered: ['delivered', 'completed'],
  declined: ['declined', 'pending'],
  cancelled: ['cancelled', 'confirmed'],
};

const PAYMENT_LABELS: Record<string, string> = { unpaid: 'Not paid', requested: 'Payment due', paid: 'Paid', failed: 'Failed', partially_paid: 'Part paid' };
function paymentLabel(payment: string | undefined): string {
  return PAYMENT_LABELS[payment ?? 'unpaid'] ?? String(payment).replace(/_/g, ' ');
}

/** The stored paymentStatus stays "unpaid" after the advance; show what the owner actually received. */
function bookingPaymentLabel(booking: { paymentStatus?: string; advance?: { status?: string | null } | null }): string {
  if (booking.paymentStatus !== 'paid' && booking.advance?.status === 'paid') return 'Advance received';
  return paymentLabel(booking.paymentStatus);
}

function paymentTone(payment: PaymentStatus): { fg: string } {
  switch (payment) {
    case 'paid':
      return { fg: '#65B998' };
    case 'requested':
      return { fg: '#D89D5C' };
    case 'failed':
      return { fg: '#E38178' };
    case 'unpaid':
    default:
      return { fg: '#A1A1AC' };
  }
}

const AVATAR_GRADIENTS: [string, string][] = [
  ['#3a2e1f', '#5a4628'],
  ['#28342f', '#3a4f47'],
  ['#3a2122', '#5a3438'],
  ['#1f2a3a', '#324558'],
  ['#3a3422', '#5a5232'],
  ['#22322f', '#324742'],
  ['#3a2638', '#5a3a58'],
];

function avatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  const [a, b] = AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
  return `linear-gradient(135deg, ${a}, ${b})`;
}

function customerInitials(name: string | null | undefined): string {
  if (!name) return '—';
  // Ignore punctuation such as "(Diya)" so the avatar shows letters, not "C(".
  const parts = name.trim().split(/\s+/).map(part => part.replace(/[()[\]{}.,'"!?*_~`-]/g, '')).filter(Boolean);
  if (parts.length === 0) return '—';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// ─── Hooks ──────────────────────────────────────────────────
function useBookings() {
  return useQuery({
    queryKey: ['bookings', 'v2'],
    refetchInterval: 60_000,
    queryFn: async () => {
      const res = await adminGet('/api/admin/bookings');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ||
            `Failed to load bookings (${res.status})`,
        );
      }
      const json = (await res.json()) as { bookings: BookingRow[] };
      return reviveTimestamps(json.bookings ?? []) as BookingRow[];
    },
  });
}

function useBookingInstallments(bookingId: string) {
  return useQuery({
    queryKey: ['admin-installments'],
    queryFn: async () => {
      const response = await adminGet('/api/admin/installments');
      if (!response.ok) throw new Error('Could not load installments');
      const body = await response.json();
      return reviveTimestamps(body.installments ?? []) as Array<{ bookingId?: string; status?: string; amount?: number }>;
    },
    select: rows => rows.filter(row => row.bookingId === bookingId),
  });
}

function usePhotographers() {
  return useQuery({
    queryKey: ['photographers-list', 'v2'],
    queryFn: async () => {
      const res = await adminGet('/api/admin/crew');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ||
            `Failed to load photographers (${res.status})`,
        );
      }
      const json = (await res.json()) as {
        members?: Array<{
          uid: string;
          name: string;
          email: string;
          phone: string;
          role: string;
          capabilities?: string[];
          isActive: boolean;
        }>;
      };
      return (json.members ?? [])
        .filter((m) => (m.role === 'photographer' || m.capabilities?.includes('photographer')) && m.isActive !== false)
        .map((m) => ({
          uid: m.uid,
          name: m.name,
          email: m.email,
          phone: m.phone,
          isActive: m.isActive,
        })) as Photographer[];
    },
  });
}

// ─── Status & Payment Options ───────────────────────────────
const STATUS_OPTIONS: { label: string; value: string }[] = [
  { label: 'All Statuses', value: '' },
  { label: 'New requests', value: 'pending' },
  { label: 'Confirmed', value: 'confirmed' },
  { label: 'Shoot in progress', value: 'in_progress' },
  { label: 'Delivery pending', value: 'completed' },
  { label: 'Delivered', value: 'delivered' },
  { label: 'Declined', value: 'declined' },
  { label: 'Cancelled', value: 'cancelled' },
];

const PAYMENT_OPTIONS: { label: string; value: string }[] = [
  { label: 'All Payments', value: '' },
  { label: 'Balance not paid', value: 'unpaid' },
  { label: 'Payment due', value: 'requested' },
  { label: 'Paid in full', value: 'paid' },
];

const SERVICE_LABELS: Record<string, string> = {
  ...SHOOT_LABELS,
  wedding: 'Wedding',
  portrait: 'Portrait',
  event: 'Event',
  corporate: 'Corporate',
  maternity: 'Maternity',
  newborn: 'Newborn',
  other: 'Other',
};

// ─── Toast Component ────────────────────────────────────────
function Toast({
  message,
  type,
  onClose,
}: {
  message: string;
  type: 'success' | 'error';
  onClose: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onClose, 4000);
    return () => clearTimeout(t);
  }, [onClose]);

  return (
    <div
      className={cn(
        'fixed top-6 right-6 z-[100] flex items-center gap-3 px-5 py-3.5 rounded-xl text-sm font-medium shadow-2xl animate-slide-in-right',
        type === 'success'
          ? 'bg-emerald-500/20 border border-emerald-500/30 text-emerald-400'
          : 'bg-red-500/20 border border-red-500/30 text-red-400',
      )}
    >
      {type === 'success' ? (
        <CheckCircle2 className="w-4 h-4 shrink-0" />
      ) : (
        <AlertCircle className="w-4 h-4 shrink-0" />
      )}
      {message}
      <button aria-label="Dismiss notification" onClick={onClose} className="ml-2 hover:opacity-70">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════
export default function BookingsPage() {
  const authUid = useAdminAuthUid();
  const { data: bookings, isLoading, isError, error } = useBookings();
  const listLoading = isLoading;
  const searchParams = useSearchParams();
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBooking, setSelectedBooking] = useState<BookingRow | null>(null);
  const [cashBooking, setCashBooking] = useState<BookingRow | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const queryClient = useQueryClient();

  // The open job lives in the URL (?open=<id>) so browser Back closes it,
  // refresh keeps it open, and links from Home/Calendar/alerts land on it.
  const router = useRouter();
  const openId = searchParams?.get('open') ?? null;
  const openBooking = useCallback((booking: BookingRow) => {
    setSelectedBooking(booking);
    const params = new URLSearchParams(searchParams?.toString() ?? '');
    params.set('open', booking.id);
    router.push(`/bookings?${params.toString()}`, { scroll: false });
  }, [router, searchParams]);
  const closeBooking = useCallback(() => {
    setSelectedBooking(null);
    const params = new URLSearchParams(searchParams?.toString() ?? '');
    params.delete('open');
    const query = params.toString();
    router.replace(query ? `/bookings?${query}` : '/bookings', { scroll: false });
  }, [router, searchParams]);
  useEffect(() => {
    if (!openId) { setSelectedBooking(null); return; }
    if (!bookings) return;
    const match = bookings.find((b) => b.id === openId);
    if (match) setSelectedBooking(current => (current?.id === match.id ? current : match));
  }, [bookings, openId]);

  // Deep-link a status filter, e.g. /bookings?status=pending ("new requests").
  useEffect(() => {
    const s = searchParams?.get('status');
    if (s && STATUS_OPTIONS.some((o) => o.value === s)) setStatusFilter(s);
  }, [searchParams]);

  const filtered = useMemo(() => {
    if (!bookings) return [];
    return bookings.filter((b) => {
      if (statusFilter && b.status !== statusFilter) return false;
      if (paymentFilter && b.paymentStatus !== paymentFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        return (
          b.customerName?.toLowerCase().includes(q) ||
          b.id.toLowerCase().includes(q) ||
          b.customerPhone?.includes(q) ||
          b.eventLocation?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [bookings, statusFilter, paymentFilter, searchQuery]);

  // Every booking is visible here — including wedding-type requests created
  // through the app's quick-book form. Hiding any service type made those
  // requests invisible and unactionable; full multi-event weddings continue
  // to live under /weddings.
  const visibleBookings = useMemo(() => bookings ?? [], [bookings]);

  // When a booking is selected, render the workspace INSTEAD of the list
  if (selectedBooking) {
    return (
      <>
        {toast && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast(null)}
          />
        )}
        <BookingDetail
          booking={selectedBooking}
          adminUid={authUid}
          onClose={closeBooking}
          onToast={(message, type) => setToast({ message, type })}
        />
      </>
    );
  }

  const cashTotal =
    cashBooking
      ? (cashBooking.price ?? cashBooking.quotation?.totalAmount ?? 0)
      : 0;
  const cashAdvancePaid =
    cashBooking?.advance?.status === 'paid'
      ? (cashBooking.advance?.paidAmount ?? 0)
      : 0;

  return (
    <div className="flex flex-col h-full animate-fade-in">
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      <AdminTopbar
        title="Bookings"
        actions={<a href="/new" className="btn-primary">+ Add booking</a>}
        sub={`${visibleBookings.length}${
          visibleBookings.length >= 500 ? '+' : ''
        } total · ${visibleBookings.filter((b) => b.status === 'pending').length} awaiting review · ${
          visibleBookings.filter((b) => b.status === 'in_progress').length
        } live now`}
      />

      <div className="flex-1 overflow-auto" style={{ padding: 22 }}>
        <div className="space-y-[14px]">
        {isError && (
          <div
            className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
            role="alert"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Could not load bookings
              {error instanceof Error ? `: ${error.message}` : '.'}
            </span>
          </div>
        )}

      {/* Filter pills (Status) */}
      <div className="flex flex-wrap items-center gap-[8px]">
        {(() => {
          const statusCounts: Record<string, number> = {};
          visibleBookings.forEach((b) => {
            statusCounts[b.status] = (statusCounts[b.status] ?? 0) + 1;
          });
          return STATUS_OPTIONS.map((o) => {
            const active = statusFilter === o.value;
            const n = o.value ? statusCounts[o.value] ?? 0 : visibleBookings.length;
            return (
              <button
                key={o.value || 'all'}
                onClick={() => setStatusFilter(o.value)}
                className="text-[11.5px] font-medium transition-colors"
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  background: active ? 'rgba(201,168,76,0.10)' : 'transparent',
                  color: active ? '#C9A84C' : '#A1A1AC',
                  border: `1px solid ${
                    active ? 'rgba(201,168,76,0.18)' : 'rgba(255,255,255,0.12)'
                  }`,
                }}
              >
                {o.label} · {n}
              </button>
            );
          });
        })()}
        <div className="ml-auto flex items-center gap-[8px]">
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="outline-none"
            style={{
              background: 'rgba(255,255,255,0.035)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 8,
              padding: '7px 28px 7px 12px',
              fontSize: 12,
              color: '#F5F2EA',
              appearance: 'none',
              backgroundImage:
                'url("data:image/svg+xml;charset=US-ASCII,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2210%22 height=%226%22 viewBox=%220 0 10 6%22%3E%3Cpath d=%22M1 1l4 4 4-4%22 stroke=%22%2355555F%22 stroke-width=%221.5%22 fill=%22none%22 stroke-linecap=%22round%22/%3E%3C/svg%3E")',
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'right 10px center',
            }}
          >
            {PAYMENT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <div className="relative min-w-[260px]">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 w-[14px] h-[14px]"
              style={{ color: '#8A8A95' }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone or place…"
              className="w-full outline-none"
              style={{
                background: 'rgba(255,255,255,0.035)',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 8,
                padding: '7px 12px 7px 32px',
                fontSize: 12,
                color: '#F5F2EA',
              }}
            />
          </div>
        </div>
      </div>

      {/* Bookings table — design-aligned row pattern */}
      <div
        style={{
          background: '#121214',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 12,
          overflow: 'hidden',
        }}
      >
        {/* Header row */}
        <div
          className="studio-record-header grid items-center"
          style={{
            gridTemplateColumns: '2fr 1.1fr 1fr 1fr 1.1fr 1fr 140px',
            padding: '10px 22px',
            fontSize: 10,
            color: '#8A8A95',
            letterSpacing: '0.5px',
            textTransform: 'uppercase',
            fontWeight: 600,
            borderBottom: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <div>Customer</div>
          <div>Service · ID</div>
          <div>Event date</div>
          <div>Status</div>
          <div>Photographer</div>
          <div>Payment</div>
          <div className="text-right">Record payment</div>
        </div>

        {/* Rows */}
        {listLoading
          ? Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="grid items-center animate-pulse"
                style={{
                  gridTemplateColumns: '2fr 1.1fr 1fr 1fr 1.1fr 1fr 140px',
                  padding: '14px 22px',
                  borderBottom: '1px solid rgba(255,255,255,0.12)',
                }}
              >
                <div className="h-[14px] bg-white/[0.04] rounded col-span-7" />
              </div>
            ))
          : filtered.map((b, i) => {
              const date = b.eventDate?.toDate?.() ?? null;
              const tone = bookingTone(b.status);
              const payTone = paymentTone(b.paymentStatus);
              return (
                <div
                  key={b.id}
                  className="studio-record-row studio-record-bookings grid items-center cursor-pointer transition-colors"
                  style={{
                    gridTemplateColumns: '2fr 1.1fr 1fr 1fr 1.1fr 1fr 140px',
                    padding: '14px 22px',
                    borderBottom:
                      i < filtered.length - 1
                        ? '1px solid rgba(255,255,255,0.12)'
                        : 'none',
                    // Gold spine marks requests awaiting review; declined rows fade back.
                    borderLeft:
                      b.status === 'pending'
                        ? '2px solid #C9A84C'
                        : b.status === 'declined'
                          ? '2px solid rgba(201,90,79,0.45)'
                          : '2px solid transparent',
                    opacity: b.status === 'declined' ? 0.55 : 1,
                  }}
                  onClick={() => openBooking(b)}
                >
                  {/* Customer with avatar */}
                  <div className="flex items-center gap-[12px] min-w-0">
                    <div
                      className="flex items-center justify-center font-serif font-semibold text-[11px] shrink-0"
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 8,
                        background: avatarGradient(b.id),
                        color: '#C9A84C',
                      }}
                    >
                      {customerInitials(b.customerName)}
                    </div>
                    <div className="min-w-0">
                      <button className="text-[13px] font-semibold text-left" style={{ color: '#F5F2EA' }} aria-label={`Open booking for ${b.customerName}`} onClick={() => openBooking(b)}>
                        {b.customerName}
                      </button>
                      <div className="text-[10.5px] mt-[2px]" style={{ color: '#A1A1AC' }}>
                        {b.customerPhone}
                      </div>
                    </div>
                  </div>

                  {/* Service · ID */}
                  <div>
                    <div className="text-[12px]" style={{ color: '#F5F2EA' }}>
                      {SERVICE_LABELS[b.serviceType] || b.serviceType}
                    </div>
                    <div className="text-[10.5px] font-mono mt-[2px]" style={{ color: '#8A8A95' }}>
                      {shortId(b.id)}
                    </div>
                  </div>

                  {/* Date */}
                  <div>
                    <div className="text-[12px] tabular-nums" style={{ color: '#F5F2EA' }}>
                      {date
                        ? date.toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : '—'}
                    </div>
                    {date && (
                      <div className="text-[10.5px] mt-[2px]" style={{ color: '#A1A1AC' }}>
                        {date.toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        })}
                      </div>
                    )}
                  </div>

                  {/* Status pill */}
                  <div>
                    <span
                      className="inline-flex items-center gap-[6px] text-[10.5px] font-medium"
                      style={{
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: tone.bg,
                        color: tone.fg,
                      }}
                    >
                      <span
                        style={{
                          width: 5,
                          height: 5,
                          borderRadius: 999,
                          background: tone.fg,
                        }}
                      />
                      {b.status ? statusLabel(b.status) : '—'}
                    </span>
                  </div>

                  {/* Photographer */}
                  <div className="text-[12px] truncate">
                    {b.assignedPhotographerName ? (
                      <span style={{ color: '#F5F2EA' }}>{b.assignedPhotographerName}</span>
                    ) : (
                      <span className="italic" style={{ color: '#8A8A95' }}>Unassigned</span>
                    )}
                  </div>

                  {/* Payment */}
                  <div>
                    <span
                      className="text-[10.5px] font-semibold uppercase tracking-[0.4px]"
                      style={{ color: payTone.fg }}
                    >
                      {b.advance?.status === 'paid' && b.paymentStatus !== 'paid'
                        ? 'Advance received'
                        : b.paymentStatus !== 'paid' && b.quotation?.status !== 'accepted' && !b.price
                        ? 'No quote yet'
                        : paymentLabel(b.paymentStatus)}
                    </span>
                    {(b.price ?? b.quotation?.totalAmount) ? (
                      <div
                        className="text-[11px] tabular-nums mt-[2px] font-mono"
                        style={{ color: '#A1A1AC' }}
                      >
                        {formatRupees(b.price ?? b.quotation?.totalAmount ?? 0)}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-end gap-[4px]" onClick={(e) => e.stopPropagation()}>
                    {b.paymentStatus === 'paid' && b.advance?.status === 'paid' ? (
                      <span className="text-[11px]" style={{ color: '#65B998' }}>
                        Paid
                      </span>
                    ) : ['pending', 'declined', 'cancelled'].includes(b.status) || (b.quotation?.status !== 'accepted' && !b.price) ? (
                      <span className="text-[11px]" style={{ color: '#8A8A95' }}>—</span>
                    ) : (
                      <RecordCashButton
                        compact
                        onClick={() => setCashBooking(b)}
                      />
                    )}
                    <DeleteRecordButton
                      compact
                      what={`the booking for ${b.customerName || 'this customer'}`}
                      warning="All quotation, installments, payments, crew assignments, deliveries and chat for this booking will be removed."
                      endpoint="/api/admin/bookings"
                      body={{ bookingId: b.id }}
                      onError={(message) => setToast({ message, type: 'error' })}
                      onDeleted={async () => {
                        await queryClient.invalidateQueries({ queryKey: ['bookings'] });
                        setToast({ message: 'Booking deleted', type: 'success' });
                      }}
                    />
                  </div>
                </div>
              );
            })}
      </div>

      {!listLoading && !isError && filtered.length === 0 && (
        <div className="text-center py-16 text-gray-500">
          No bookings found matching your filters.
        </div>
      )}
        </div>
      </div>
      {cashBooking && (
        <RecordPaymentDialog
          parentType="booking"
          parentId={cashBooking.id}
          advanceOpen={cashBooking.advance?.status !== 'paid'}
          advanceAmountPaise={cashBooking.advance?.amount ?? null}
          balanceOpen={cashBooking.paymentStatus !== 'paid'}
          balanceAmountPaise={Math.max(0, cashTotal - cashAdvancePaid)}
          onClose={() => setCashBooking(null)}
          onRecorded={() => {
            void queryClient.invalidateQueries({ queryKey: ['bookings'] });
            setToast({
              message: 'Payment recorded — the customer app updates immediately',
              type: 'success',
            });
          }}
        />
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// BOOKING DETAIL SLIDE-OVER
// ═══════════════════════════════════════════════════════════════
function BookingDetail({
  booking,
  adminUid,
  onClose,
  onToast,
}: {
  booking: BookingRow;
  adminUid: string | null | undefined;
  onClose: () => void;
  onToast: (message: string, type: 'success' | 'error') => void;
}) {
  const queryClient = useQueryClient();
  const bookingInstallments = useBookingInstallments(booking.id);
  const { data: photographers } = usePhotographers();
  type WorkspaceTab =
    | 'overview'
    | 'events'
    | 'crew'
    | 'deliverables'
    | 'payments'
    | 'activity';
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [showRecordCash, setShowRecordCash] = useState(false);

  // Live booking data
  const [liveBooking, setLiveBooking] = useState<BookingRow>(booking);

  useEffect(() => {
    const unsub = onSnapshot(doc(clientDb, 'bookings', booking.id), (snap) => {
      if (snap.exists()) {
        setLiveBooking({ id: snap.id, ...snap.data() } as BookingRow);
      }
    });
    return () => unsub();
  }, [booking.id]);

  const [priceInput, setPriceInput] = useState(
    liveBooking.price ? String(paiseToRupees(liveBooking.price)) : '',
  );
  const [showReassign, setShowReassign] = useState(false);

  // Work log state
  const [workLog, setWorkLog] = useState<WorkLog | null>(null);

  // Fetch work log
  useEffect(() => {
    getDocs(
      query(
        collection(clientDb, 'workLogs'),
        where('bookingId', '==', booking.id),
      ),
    ).then((snap) => {
      if (!snap.empty) {
        const d = snap.docs[0];
        setWorkLog({ id: d.id, ...d.data() } as WorkLog);
      }
    });
  }, [booking.id]);

  const updateBooking = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      await callFn('updateBooking', { bookingId: booking.id, updates: data });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });

  const handleAssign = useCallback(
    (photographer: Photographer) => {
      updateBooking.mutate(
        {
          assignedPhotographerId: photographer.uid,
          assignedPhotographerName: photographer.name,
          status: liveBooking.status === 'pending' ? 'confirmed' : liveBooking.status,
        },
        {
          onSuccess: () => {
            onToast(`Assigned ${photographer.name} successfully`, 'success');
            setShowReassign(false);
          },
          onError: () => onToast('Failed to assign photographer', 'error'),
        },
      );
    },
    [updateBooking, liveBooking.status, onToast],
  );

  const handleSetPrice = useCallback(() => {
    const rupees = parseFloat(priceInput);
    if (isNaN(rupees) || rupees <= 0) return;
    updateBooking.mutate(
      { price: rupeesToPaise(rupees) },
      {
        onSuccess: () => onToast(`Price set to ₹${rupees.toLocaleString('en-IN')}`, 'success'),
        onError: () => onToast('Failed to set price', 'error'),
      },
    );
  }, [priceInput, updateBooking, onToast]);

  const handleStatusChange = useCallback(
    (status: BookingStatus) => {
      updateBooking.mutate(
        { status },
        {
          onSuccess: () => onToast(`Status updated to ${statusLabel(status)}`, 'success'),
          onError: () => onToast('Failed to update status', 'error'),
        },
      );
    },
    [updateBooking, onToast],
  );

  // ── Request triage (pending bookings) ──────────────────────
  const handleAcceptRequest = useCallback(() => {
    updateBooking.mutate(
      { status: 'confirmed' },
      {
        onSuccess: () =>
          onToast(
            `Request accepted — ${liveBooking.customerName ?? 'customer'} has been notified`,
            'success',
          ),
        onError: () => onToast('Failed to accept request', 'error'),
      },
    );
  }, [updateBooking, onToast, liveBooking.customerName]);

  const handleDeclineRequest = useCallback(() => {
    const reason = window.prompt(
      'Why is this request being declined?\nThis note is shared with the customer. Leave blank for a generic message.',
    );
    if (reason === null) return; // cancelled
    updateBooking.mutate(
      { status: 'declined', declineReason: reason.trim() || null },
      {
        onSuccess: () =>
          onToast('Request declined — the customer has been notified', 'success'),
        onError: () => onToast('Failed to decline request', 'error'),
      },
    );
  }, [updateBooking, onToast]);

  // The server refuses payments on declined/cancelled jobs, so don't offer the button.
  const cashOutstanding =
    !['declined', 'cancelled'].includes(liveBooking.status) &&
    (liveBooking.paymentStatus !== 'paid' ||
      liveBooking.advance?.status !== 'paid');

  // Compute hero KPIs
  const eventDate = liveBooking.eventDate?.toDate?.() ?? null;
  const daysToEvent = eventDate ? Math.max(0, calendarDaysUntil(eventDate) ?? 0) : null;
  const totalContract = contractTotalPaise(liveBooking);
  const advancePaid = advancePaidPaise(liveBooking.advance);
  const received = liveBooking.paymentStatus === 'paid' ? totalContract : bookingInstallments.data ? computeReceived({ advance: liveBooking.advance, installments: bookingInstallments.data }) : null;
  const paymentPct = received == null ? null : totalContract > 0 ? Math.min(100, Math.round(received / totalContract * 100)) : 0;
  const progressIdx = liveBooking.progress?.stage
    ? PROGRESS_STAGE_ORDER.indexOf(liveBooking.progress.stage as never)
    : -1;
  const progressTotal = PROGRESS_STAGE_ORDER.length;

  const TABS: { id: WorkspaceTab; label: string }[] = [
    { id: 'overview', label: '1 · Overview' },
    { id: 'payments', label: '2 · Quote & payments' },
    { id: 'crew', label: '3 · Team' },
    { id: 'events', label: '4 · Shoot day' },
    { id: 'deliverables', label: '5 · Photos & delivery' },
    { id: 'activity', label: 'Activity' },
  ];

  return (
    <div
      className="flex flex-col h-full animate-fade-in"
      style={{ background: '#0A0A0B' }}
    >
        {/* Topbar */}
        <div
          className="studio-detail-topbar flex items-center gap-[16px] shrink-0"
          style={{
            height: 56,
            padding: '0 28px',
            borderBottom: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <div className="flex-1 min-w-0">
            <div
              className="font-display text-[16px] font-semibold tracking-[-0.2px] truncate"
              style={{ color: '#F5F2EA' }}
            >
              Bookings · {liveBooking.customerName}
            </div>
            <div
              className="text-[11px] mt-[1px] truncate font-mono"
              style={{ color: '#A1A1AC' }}
            >
              #{shortId(liveBooking.id)} · Created{' '}
              {liveBooking.createdAt
                ? formatDate(liveBooking.createdAt)
                : '—'}
            </div>
          </div>
          <a
            href={`tel:${liveBooking.customerPhone}`}
            className="text-[11.5px] font-medium"
            style={{
              padding: '7px 12px',
              background: 'transparent',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 8,
              color: '#A1A1AC',
            }}
          >
            <span className="inline-flex items-center gap-[6px]">
              <Phone className="w-[12px] h-[12px]" /> Call
            </span>
          </a>
          {cashOutstanding && (
            <RecordCashButton onClick={() => setShowRecordCash(true)} />
          )}
          <DeleteRecordButton
            what={`the booking for ${booking.customerName || 'this customer'}`}
            warning="All quotation, installments, payments, crew assignments, deliveries and chat for this booking will be removed."
            endpoint="/api/admin/bookings"
            body={{ bookingId: booking.id }}
            onError={(message) => onToast(message, 'error')}
            onDeleted={async () => {
              await queryClient.invalidateQueries({ queryKey: ['bookings'] });
              onToast('Booking deleted', 'success');
              onClose();
            }}
          />
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-white/[0.06]"
            style={{ color: '#A1A1AC' }}
            aria-label="Back to bookings"
          >
            <X className="w-[16px] h-[16px]" />
          </button>
        </div>

        {/* Hero strip */}
        <div
          className="shrink-0"
          style={{
            padding: '18px 28px',
            borderBottom: '1px solid rgba(255,255,255,0.12)',
            background:
              'linear-gradient(180deg, rgba(201,168,76,0.04), transparent)',
          }}
        >
          <div className="studio-detail-hero flex items-center gap-[20px]">
            <div
              className="flex items-center justify-center font-serif font-semibold shrink-0"
              style={{
                width: 56,
                height: 56,
                borderRadius: 12,
                background: avatarGradient(liveBooking.id),
                fontSize: 18,
                color: '#C9A84C',
                border: '1px solid rgba(201,168,76,0.2)',
              }}
            >
              {customerInitials(liveBooking.customerName)}
            </div>
            <div className="flex-1 min-w-0">
              <div
                className="font-display font-semibold tracking-[-0.4px] truncate"
                style={{ fontSize: 22, color: '#F5F2EA' }}
              >
                {liveBooking.customerName}
              </div>
              <div
                className="flex flex-wrap gap-[14px] mt-[4px] text-[11.5px]"
                style={{ color: '#A1A1AC' }}
              >
                {liveBooking.eventLocation && (
                  <span className="inline-flex items-center gap-[4px]">
                    <MapPin className="w-[11px] h-[11px]" />{' '}
                    {liveBooking.eventLocation}
                  </span>
                )}
                {eventDate && (
                  <span className="inline-flex items-center gap-[4px]">
                    <Calendar className="w-[11px] h-[11px]" />{' '}
                    {eventDate.toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                )}
                <span className="inline-flex items-center gap-[4px]">
                  <Tag className="w-[11px] h-[11px]" />{' '}
                  {SERVICE_LABELS[liveBooking.serviceType] ||
                    liveBooking.serviceType}{' '}
                  · {totalContract ? formatRupees(totalContract) : 'No quote'}
                </span>
                <span className="inline-flex items-center gap-[4px]">
                  <UsersIcon className="w-[11px] h-[11px]" />{' '}
                  {liveBooking.assignedPhotographerName ?? 'Unassigned'}
                </span>
              </div>
            </div>
            <div className="flex gap-[24px]">
              <HeroKPI
                label="Status"
                value={statusLabel(liveBooking.status)}
                color="#C9A84C"
              />
              <HeroKPI
                label="Payment"
                value={paymentPct == null ? '—' : `${paymentPct}%`}
                color="#65B998"
              />
              <HeroKPI
                label="Days to event"
                value={daysToEvent != null ? String(daysToEvent) : '—'}
                color="#C9A84C"
                big
              />
            </div>
          </div>
        </div>

        {/* Tab strip */}
        <div
          className="studio-detail-tabs flex shrink-0"
          style={{
            padding: '0 28px',
            borderBottom: '1px solid rgba(255,255,255,0.12)',
            gap: 4,
          }}
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              aria-pressed={activeTab === t.id}
              onClick={() => setActiveTab(t.id)}
              className="text-[12px] font-medium transition-colors"
              style={{
                padding: '12px 14px',
                color: activeTab === t.id ? '#C9A84C' : '#A1A1AC',
                borderBottom:
                  activeTab === t.id
                    ? '2px solid #C9A84C'
                    : '2px solid transparent',
                marginBottom: -1,
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab content — 2-column layout: main work surface + tab-specific side panel */}
        <div className="flex-1 overflow-y-auto" style={{ padding: 0 }}>
          <div
            className="grid studio-workspace-grid"
            style={{
              gridTemplateColumns: 'minmax(0, 1fr) 340px',
              gap: 14,
              padding: 22,
              alignItems: 'start',
            }}
          >
            {/* Right-column side panel mounted via order:1 column-2; rendered first to keep JSX simple */}
            <div className="space-y-6">
              {/* ── OVERVIEW: Guided next step / request triage ── */}
              {activeTab === 'overview' && (
                <NextStepCard
                  booking={liveBooking}
                  busy={updateBooking.isPending}
                  onAccept={handleAcceptRequest}
                  onDecline={handleDeclineRequest}
                  onNavigate={setActiveTab}
                  onRecordCash={() => setShowRecordCash(true)}
                />
              )}

              {activeTab === 'overview' && <><QuotePreview quotation={liveBooking.quotation}/><Section title="Requested coverage"><BookingRequirementsEditor key={liveBooking.id} booking={liveBooking} onSave={async updates=>{await updateBooking.mutateAsync(updates);setLiveBooking(current=>({...current,...updates}));onToast('Requested coverage saved','success');}}/><a className="mt-3 inline-block text-sm text-gold underline" href={`/operations?parentType=booking&parentId=${encodeURIComponent(liveBooking.id)}`}>Shoot costs, payments and profit</a></Section></>}
              {/* ── OVERVIEW: Live event hero card ── */}
              {activeTab === 'overview' && (
                <OverviewLiveCard booking={liveBooking} />
              )}

              {/* ── OVERVIEW: Stage-by-stage timeline ── */}
              {activeTab === 'overview' && (
                <OverviewStageTimeline booking={liveBooking} />
              )}

              {/* ── OVERVIEW: Customer Information ── */}
              {activeTab === 'overview' && (
              <Section title="Customer Information" icon={<User className="w-3.5 h-3.5" />}>
                <InfoRow label="Name" value={liveBooking.customerName} />
                <InfoRow
                  label="Phone"
                  value={
                    <a
                      href={`tel:${liveBooking.customerPhone}`}
                      className="text-gold hover:text-gold-light transition-colors flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      {liveBooking.customerPhone}
                    </a>
                  }
                />
              </Section>
              )}

              {/* ── OVERVIEW: Event Details ── */}
              {activeTab === 'overview' && (
              <Section title="Event Details" icon={<Calendar className="w-3.5 h-3.5" />}>
                <InfoRow
                  label="Service"
                  value={
                    <span className="inline-flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-gold" />
                      {SERVICE_LABELS[liveBooking.serviceType] || liveBooking.serviceType}
                    </span>
                  }
                />
                <InfoRow
                  label="Date"
                  value={liveBooking.eventDate ? formatDate(liveBooking.eventDate) : '—'}
                />
                <InfoRow
                  label="Time"
                  value={
                    liveBooking.eventDate
                      ? liveBooking.eventDate.toDate().toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '—'
                  }
                />
                <InfoRow
                  label="Location"
                  value={
                    liveBooking.eventLocation ? (
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-gold shrink-0" />
                        {liveBooking.eventLocation}
                      </span>
                    ) : (
                      '—'
                    )
                  }
                />
                <InfoRow
                  label="Cameras"
                  value={
                    liveBooking.cameraCount
                      ? `${liveBooking.cameraCount} ${liveBooking.cameraCount === 1 ? 'camera' : 'cameras'}`
                      : '—'
                  }
                />
                <InfoRow
                  label="Notes"
                  value={liveBooking.specialRequests || liveBooking.notes || '—'}
                />
              </Section>
              )}

              {/* ── CREW: Status & Assignment ── */}
              {activeTab === 'crew' && (
              <Section title="Status & Assignment" icon={<Camera className="w-3.5 h-3.5" />}>
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-gray-400 w-28 shrink-0">Status</span>
                    <div className="relative">
                      <select
                        value={liveBooking.status}
                        onChange={(e) =>
                          handleStatusChange(e.target.value as BookingStatus)
                        }
                        className="appearance-none bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 pr-8 text-sm text-[#F5F2EA] outline-none transition-all focus:border-gold/50"
                      >
                        {(MANUAL_STATUS_MOVES[liveBooking.status] ?? [liveBooking.status]).map((value) => (
                          <option key={value} value={value}>
                            {value === liveBooking.status ? `${statusLabel(value)} (current)` : `Move to: ${statusLabel(value)}`}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500 pointer-events-none" />
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="text-sm text-gray-400 w-28 shrink-0 mt-2">Photographer</span>
                    <div className="flex-1">
                      {liveBooking.assignedPhotographerName && !showReassign ? (
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-[#F5F2EA]">
                            {liveBooking.assignedPhotographerName}
                          </span>
                          <button
                            onClick={() => setShowReassign(true)}
                            className="text-xs text-gold hover:text-gold-light transition-colors underline"
                          >
                            Reassign
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="relative">
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                const p = photographers?.find(
                                  (ph) => ph.uid === e.target.value,
                                );
                                if (p) handleAssign(p);
                              }}
                              className="appearance-none w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 pr-8 text-sm text-[#F5F2EA] outline-none transition-all focus:border-gold/50"
                            >
                              <option value="" disabled>
                                Select photographer…
                              </option>
                              {photographers?.map((p) => (
                                <option key={p.uid} value={p.uid}>
                                  {p.name} — {p.phone}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500 pointer-events-none" />
                          </div>
                          {showReassign && (
                            <button
                              onClick={() => setShowReassign(false)}
                              className="text-xs text-gray-500 hover:text-gray-300"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </Section>
              )}

              {activeTab === 'payments' && cashOutstanding && (
                <div
                  className="flex items-center justify-between gap-4 flex-wrap"
                  style={{
                    padding: '16px 18px',
                    background:
                      'linear-gradient(135deg, rgba(201,168,76,0.16), rgba(201,168,76,0.04))',
                    border: '1px solid rgba(201,168,76,0.38)',
                    borderRadius: 12,
                  }}
                >
                  <div>
                    <div className="font-semibold" style={{ fontSize: 14, color: '#F5F2EA' }}>
                      Customer paid you?
                    </div>
                    <p className="text-[12px] mt-1" style={{ color: '#A1A1AC' }}>
                      Record cash or UPI here once it reaches you. The customer
                      app updates at once.
                    </p>
                  </div>
                  <RecordCashButton onClick={() => setShowRecordCash(true)} />
                </div>
              )}

              {/* ── PAYMENTS: Big 3-number summary row ── */}
              {activeTab === 'payments' && (
                <PaymentsSummaryRow booking={liveBooking} />
              )}

              {/* ── PAYMENTS: Quotation ── */}
              {activeTab === 'payments' && (
              <QuotationSection
                booking={liveBooking}
                onToast={onToast}
              />
              )}

              {/* ── PAYMENTS: Advance Payment ── */}
              {activeTab === 'payments' && (
              <AdvanceSection
                booking={liveBooking}
                onToast={onToast}
              />
              )}

              {/* ── PAYMENTS: Discount + Balance Payment ── */}
              {activeTab === 'payments' && (
                <BalancePaymentSection booking={liveBooking} onToast={onToast} />
              )}

              {/* ── PAYMENTS: Installments ── */}
              {activeTab === 'payments' &&
                liveBooking.advance?.status === 'paid' && (
                <Section
                  title="Installments"
                  icon={<IndianRupee className="w-3.5 h-3.5" />}
                >
                  <BookingInstallmentsPanel
                    bookingId={liveBooking.id}
                    totalPaise={
                      liveBooking.price ??
                      liveBooking.quotation?.totalAmount ??
                      0
                    }
                    advancePaidPaise={
                      liveBooking.advance?.status === 'paid'
                        ? (liveBooking.advance?.paidAmount ?? 0)
                        : 0
                    }
                    onToast={onToast}
                  />
                </Section>
              )}

              {/* ── EVENTS: Live Tracking ── */}
              {activeTab === 'events' && (
              <Section title="Live Tracking" icon={<ClipboardList className="w-3.5 h-3.5" />}>
                <StageStepper
                  progress={liveBooking.progress}
                  target={{ kind: 'booking', bookingId: liveBooking.id }}
                  onToast={onToast}
                />
              </Section>
              )}

              {/* ── CREW: Work Assignments ── */}
              {activeTab === 'crew' && (
              <Section title="Work Assignments" icon={<ClipboardList className="w-3.5 h-3.5" />}>
                <WorkAssignmentsPanel
                  target={{ kind: 'booking', bookingId: liveBooking.id }}
                  onToast={onToast}
                />
              </Section>
              )}

              {/* ── DELIVERABLES: Top KPI stat row ── */}
              {activeTab === 'deliverables' && (
                <DeliverablesStatsRow booking={liveBooking} />
              )}

              {/* ── DELIVERABLES: Production pipeline ── */}
              {activeTab === 'deliverables' && (
                <DeliverablesPipeline booking={liveBooking} />
              )}

              {/* ── DELIVERABLES: Album lifecycle ── */}
              {activeTab === 'deliverables' && (
              <Section title="Album" icon={<ImagePlus className="w-3.5 h-3.5" />}>
                <LifecycleStepper
                  track="album"
                  lifecycle={liveBooking.album as never}
                  target={{ kind: 'booking', bookingId: liveBooking.id }}
                  onToast={onToast}
                />
              </Section>
              )}

              {/* ── DELIVERABLES: Hard-disk delivery lifecycle ── */}
              {activeTab === 'deliverables' && (
              <Section title="Disk Delivery" icon={<HardDrive className="w-3.5 h-3.5" />}>
                <LifecycleStepper
                  track="diskDelivery"
                  lifecycle={liveBooking.diskDelivery as never}
                  target={{ kind: 'booking', bookingId: liveBooking.id }}
                  onToast={onToast}
                />
              </Section>
              )}

              {/* ── DELIVERABLES: Photo release ── */}
              {activeTab === 'deliverables' && (
              <Section title="Photos & videos" icon={<ImagePlus className="w-3.5 h-3.5" />}>
                <BookingDeliveryPanel
                  bookingId={liveBooking.id}
                  paymentCleared={
                    liveBooking.paymentStatus === 'paid' ||
                    liveBooking.advance?.status === 'paid'
                  }
                  onToast={onToast}
                />
              </Section>
              )}

              {activeTab === 'deliverables' && (
                <Section title="Disks & folders" icon={<HardDrive className="w-3.5 h-3.5" />}>
                  <StorageRecordPanel target={{ kind: 'booking', bookingId: liveBooking.id }} onToast={onToast} />
                </Section>
              )}

              {/* ── CREW: Work Log ── */}
              {activeTab === 'crew' && (
              <Section title="Work Log" icon={<ClipboardList className="w-3.5 h-3.5" />}>
                {workLog ? (
                  <div className="space-y-2">
                    <InfoRow label="Hours Worked" value={`${workLog.hoursWorked}h`} />
                    <InfoRow
                      label="GPS Points"
                      value={`${workLog.gpsLog?.length || 0} points logged`}
                    />
                    {workLog.notes && <InfoRow label="Notes" value={workLog.notes} />}
                    {workLog.submittedAt && (
                      <InfoRow
                        label="Submitted"
                        value={formatDateTime(workLog.submittedAt)}
                      />
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 italic">No work log submitted yet.</p>
                )}
              </Section>
              )}

              {/* ── ACTIVITY: Audit timeline (compiled from booking timestamps) ── */}
              {activeTab === 'activity' && (
                <ActivityTimelineSection booking={liveBooking} />
              )}

              {/* ── ACTIVITY: Record Meta ── */}
              {activeTab === 'activity' && (
              <Section title="Record" icon={<FileText className="w-3.5 h-3.5" />}>
                <InfoRow
                  label="Created"
                  value={liveBooking.createdAt ? formatDateTime(liveBooking.createdAt) : '—'}
                />
                <InfoRow
                  label="Updated"
                  value={liveBooking.updatedAt ? formatDateTime(liveBooking.updatedAt) : '—'}
                />
                <InfoRow
                  label="Full ID"
                  value={
                    <span className="font-mono text-xs break-all text-gray-400">
                      {liveBooking.id}
                    </span>
                  }
                />
              </Section>
              )}

              {/* ── ACTIVITY: Customer chat (real-time) ── */}
              {activeTab === 'activity' && (
                <Section title="Chat with customer" icon={<MessageSquare className="w-3.5 h-3.5" />}>
                  <ChatSection
                    bookingId={booking.id}
                    adminUid={adminUid}
                  />
                </Section>
              )}
            </div>

            {/* Right-side panel — swaps content per active tab */}
            <BookingWorkspaceSidebar
              booking={liveBooking}
              activeTab={activeTab}
            />
          </div>
        </div>
      {showRecordCash && (
        <RecordPaymentDialog
          parentType="booking"
          parentId={liveBooking.id}
          advanceOpen={liveBooking.advance?.status !== 'paid'}
          advanceAmountPaise={liveBooking.advance?.amount ?? null}
          balanceOpen={liveBooking.paymentStatus !== 'paid'}
          balanceAmountPaise={Math.max(0, totalContract - advancePaid)}
          onClose={() => setShowRecordCash(false)}
          onRecorded={() => {
            void queryClient.invalidateQueries({ queryKey: ['bookings'] });
            onToast('Payment recorded — the customer app updates immediately', 'success');
          }}
        />
      )}
    </div>
  );
}

// ─── Guided next-step card: request triage + lifecycle prompts ──
// The admin should never have to hunt for "what do I do with this booking" —
// this card always shows the single most useful action (or a clear waiting state).
function NextStepCard({
  booking,
  busy,
  onAccept,
  onDecline,
  onNavigate,
  onRecordCash,
}: {
  booking: BookingRow;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onNavigate: (tab: 'events' | 'crew' | 'deliverables' | 'payments') => void;
  onRecordCash?: () => void;
}) {
  const queryClient = useQueryClient();
  const [agreeing, setAgreeing] = useState(false);
  const [agreeError, setAgreeError] = useState<string | null>(null);
  const markAgreed = async () => {
    if (!window.confirm(`Record that ${booking.customerName ?? 'the customer'} agreed to this quotation in person or by phone?`)) return;
    setAgreeing(true);
    setAgreeError(null);
    try {
      await callFn('acceptBookingQuotation', { bookingId: booking.id, expectedVersion: booking.quotation?.version ?? 0 });
      await queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (error) {
      setAgreeError(error instanceof Error ? error.message : 'Could not record the agreement.');
    } finally {
      setAgreeing(false);
    }
  };
  const qStatus = booking.quotation?.status ?? 'draft';
  const advStatus = booking.advance?.status ?? 'not_requested';
  const name = booking.customerName ?? 'the customer';

  // ── Fresh request: explicit triage decision ──
  if (booking.status === 'pending') {
    return (
      <div
        style={{
          background:
            'linear-gradient(135deg, rgba(201,168,76,0.12), rgba(201,168,76,0.03))',
          border: '1px solid rgba(201,168,76,0.35)',
          borderRadius: 12,
          padding: '16px 18px',
        }}
      >
        <div className="flex items-center gap-[8px]">
          <AlertCircle className="w-[14px] h-[14px]" style={{ color: '#C9A84C' }} />
          <span className="font-semibold" style={{ fontSize: 13, color: '#F5F2EA' }}>
            New booking request — needs review
          </span>
        </div>
        <p
          className="text-[11.5px] mt-[6px]"
          style={{ color: '#A1A1AC', lineHeight: 1.55 }}
        >
          Accept to put it on the calendar and notify{' '}
          {booking.customerName ?? 'the customer'} (then send a quotation from the
          Payments tab), or decline if you can&apos;t take this date.
        </p>
        <div className="flex gap-[10px] mt-[12px]">
          <button
            onClick={onAccept}
            disabled={busy}
            className="flex items-center gap-[6px] disabled:opacity-50"
            style={{
              padding: '8px 16px',
              background: '#C9A84C',
              color: '#1a1408',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <CheckCircle2 className="w-[13px] h-[13px]" /> Accept request
          </button>
          <button
            onClick={onDecline}
            disabled={busy}
            className="disabled:opacity-50"
            style={{
              padding: '8px 16px',
              background: 'transparent',
              border: '1px solid rgba(201,90,79,0.4)',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 500,
              color: '#E38178',
            }}
          >
            Decline
          </button>
        </div>
      </div>
    );
  }

  if (booking.status === 'declined') {
    return (
      <div
        style={{
          background: 'rgba(201,90,79,0.06)',
          border: '1px solid rgba(201,90,79,0.25)',
          borderRadius: 12,
          padding: '14px 18px',
        }}
      >
        <div className="flex items-center gap-[8px]">
          <X className="w-[14px] h-[14px]" style={{ color: '#E38178' }} />
          <span className="font-semibold" style={{ fontSize: 13, color: '#E38178' }}>
            This request was declined
          </span>
        </div>
        {booking.declineReason && (
          <p className="text-[11.5px] mt-[6px]" style={{ color: '#A1A1AC' }}>
            Reason shared with the customer: &ldquo;{booking.declineReason}&rdquo;
          </p>
        )}
      </div>
    );
  }

  // ── Lifecycle prompt for every stage past triage ──
  let text = '';
  let waiting = false;
  let actionLabel: string | null = null;
  let actionTab: 'events' | 'crew' | 'deliverables' | 'payments' = 'payments';

  if (booking.status === 'confirmed') {
    if (qStatus === 'draft') {
      text = `${name} is confirmed. Next: prepare and send a quotation.`;
      actionLabel = 'Prepare quotation';
      actionTab = 'payments';
    } else if (qStatus === 'sent' || qStatus === 'revised') {
      text = `Quotation sent — waiting for ${name} to accept it in the app. If they agreed in person or by phone, record it here.`;
      waiting = true;
      actionLabel = 'Customer agreed — mark accepted';
    } else if (qStatus === 'rejected') {
      text = `${name} declined the quotation. Revise it and resend.`;
      actionLabel = 'Revise quotation';
      actionTab = 'payments';
    } else if (advStatus === 'not_requested') {
      text = 'Quotation accepted. Set the advance amount to lock the date in.';
      actionLabel = 'Set advance';
      actionTab = 'payments';
    } else if (advStatus === 'requested') {
      text = `Advance due — record it when ${name} pays you (UPI or cash).`;
      waiting = true;
      actionLabel = 'Record payment';
    } else if (!booking.assignedPhotographerId) {
      text = 'Advance received. Assign a photographer to own this event.';
      actionLabel = 'Assign crew';
      actionTab = 'crew';
    } else {
      text = 'All set. On the shoot day, the crew starts the job from their app — or update the stages yourself here.';
      actionLabel = 'Open shoot day';
      actionTab = 'events';
    }
  } else if (booking.status === 'in_progress') {
    text = 'Event is live right now — follow the stages as the crew updates them.';
    actionLabel = 'Open live tracking';
    actionTab = 'events';
  } else if (booking.status === 'completed') {
    text =
      'Session complete. Move photos through album & disk delivery, then release.';
    actionLabel = 'Go to deliverables';
    actionTab = 'deliverables';
  } else if (booking.status === 'cancelled') {
    text = 'This booking was cancelled. Nothing else to do.';
  } else if (booking.status === 'delivered') {
    if (booking.paymentStatus === 'paid') {
      text = 'Fully delivered and paid — nothing left to do.';
      waiting = false;
    } else {
      text = 'Delivered. Record the remaining balance when the customer pays.';
      waiting = true;
      actionLabel = 'Record payment';
    }
  }

  return (
    <div
      className="flex items-center justify-between gap-3 flex-wrap"
      style={{
        background: '#121214',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 12,
        padding: '13px 18px',
      }}
    >
      <div className="flex items-center gap-[10px] min-w-0">
        <span
          className="shrink-0"
          style={{
            width: 7,
            height: 7,
            borderRadius: 999,
            background: waiting ? '#D89D5C' : '#C9A84C',
            boxShadow: waiting ? 'none' : '0 0 6px rgba(201,168,76,0.6)',
          }}
        />
        <span className="text-[12.5px]" style={{ color: '#F5F2EA', lineHeight: 1.45 }}>
          {text}
          {agreeError && <span className="block mt-1" style={{ color: '#E38178' }}>{agreeError}</span>}
        </span>
      </div>
      {actionLabel && (
        <button
          disabled={agreeing}
          onClick={() =>
            actionLabel === 'Customer agreed — mark accepted'
              ? void markAgreed()
              : actionLabel === 'Record payment' && onRecordCash
              ? onRecordCash()
              : onNavigate(actionTab)
          }
          className="flex items-center gap-[6px] whitespace-nowrap"
          style={{
            padding: '7px 14px',
            background: 'rgba(201,168,76,0.10)',
            border: '1px solid rgba(201,168,76,0.25)',
            borderRadius: 8,
            fontSize: 11.5,
            fontWeight: 600,
            color: '#C9A84C',
          }}
        >
          {actionLabel}
          <ChevronDown
            style={{
              transform: 'rotate(-90deg)',
              width: 12,
              height: 12,
            }}
          />
        </button>
      )}
    </div>
  );
}

// ─── Right-side panel that swaps content based on active tab ──
function BookingWorkspaceSidebar({
  booking,
  activeTab,
}: {
  booking: BookingRow;
  activeTab: 'overview' | 'events' | 'crew' | 'deliverables' | 'payments' | 'activity';
}) {
  const eventDate = booking.eventDate?.toDate?.();
  const total = contractTotalPaise(booking);
  const advance = advancePaidPaise(booking.advance);
  const outstanding = Math.max(0, total - advance);

  return (
    <div className="space-y-[14px]" style={{ position: 'sticky', top: 22 }}>
      {/* OVERVIEW · couple + payments + service quick view */}
      {activeTab === 'overview' && (
        <>
          <SidePanel title="Customer">
            <div className="flex items-center gap-[10px]">
              <div
                className="flex items-center justify-center font-serif font-semibold text-[12px] shrink-0"
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  background: avatarGradient(booking.id),
                  color: '#C9A84C',
                }}
              >
                {customerInitials(booking.customerName)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-medium truncate" style={{ color: '#F5F2EA' }}>
                  {booking.customerName}
                </div>
                <a
                  href={`tel:${booking.customerPhone}`}
                  className="text-[11px] font-mono inline-flex items-center gap-[4px] mt-[2px]"
                  style={{ color: '#A1A1AC' }}
                >
                  <Phone className="w-[10px] h-[10px]" />
                  {booking.customerPhone}
                </a>
              </div>
            </div>
          </SidePanel>

          <SidePanel title="Payments" right={total ? formatRupees(advance) + ' / ' + formatRupees(total) : '—'}>
            <div className="h-[5px] rounded mt-[2px] mb-[12px] overflow-hidden" style={{ background: 'rgba(255,255,255,0.12)' }}>
              <div
                className="h-full"
                style={{
                  width: total > 0 ? `${Math.min(100, (advance / total) * 100)}%` : '0%',
                  background: '#C9A84C',
                }}
              />
            </div>
            <SideRow label={bookingPaymentLabel(booking)} value={total ? formatRupees(total) : 'No quote'} valueTone="#C9A84C" />
            {outstanding > 0 && (
              <SideRow label="Outstanding" value={formatRupees(outstanding)} valueTone="#D89D5C" />
            )}
          </SidePanel>

          <SidePanel title="Schedule">
            <SideRow label="Event date" value={eventDate ? eventDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'} />
            <SideRow label="Time" value={eventDate ? eventDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '—'} />
            <SideRow label="Cameras" value={booking.cameraCount ? String(booking.cameraCount) : '—'} />
          </SidePanel>
        </>
      )}

      {/* EVENTS · coverage breakdown */}
      {activeTab === 'events' && (
        <SidePanel title="Coverage">
          <SideRow label="Service" value={SERVICE_LABELS[booking.serviceType] || booking.serviceType} />
          <SideRow label="Cameras" value={booking.cameraCount ? `${booking.cameraCount}` : '—'} />
          <SideRow label="Lead crew" value={booking.assignedPhotographerName ?? 'Unassigned'} />
          <SideRow
            label="Notes"
            value={booking.specialRequests || booking.notes || '—'}
          />
        </SidePanel>
      )}

      {/* CREW · payout summary */}
      {activeTab === 'crew' && (
        <SidePanel title="Crew payout (this booking)">
          {booking.assignedPhotographerName ? (
            <>
              <SideRow
                label={booking.assignedPhotographerName}
                value={total ? formatRupees(Math.round(total * 0.35)) : '—'}
                valueMono
              />
              <div
                style={{
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: '1px solid rgba(255,255,255,0.12)',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span className="text-[12px] font-semibold" style={{ color: '#F5F2EA' }}>
                  Estimated total
                </span>
                <span
                  className="font-display font-semibold tabular-nums"
                  style={{ fontSize: 13, color: '#C9A84C' }}
                >
                  {total ? formatRupees(Math.round(total * 0.35)) : '—'}
                </span>
              </div>
              <p
                className="text-[10.5px] italic mt-[10px]"
                style={{ color: '#8A8A95' }}
              >
                Payouts default to 35% of contract. Override via crew assignments.
              </p>
            </>
          ) : (
            <p className="text-[11.5px] italic" style={{ color: '#A1A1AC' }}>
              Assign crew to compute payout.
            </p>
          )}
        </SidePanel>
      )}

      {/* DELIVERABLES · couple feedback (uses chat as proxy) */}
      {activeTab === 'deliverables' && (
        <DeliverablesCoupleFeedback bookingId={booking.id} />
      )}

      {/* PAYMENTS · quick actions + add-ons (UI for the Open Add-ons workflow) */}
      {activeTab === 'payments' && (
        <>
          <PaymentQuickActions booking={booking} />

          <SidePanel title="Status flags">
            <SideRow
              label="Quotation"
              value={(booking.quotation?.status ?? 'draft').toUpperCase()}
              valueTone="#C9A84C"
            />
            <SideRow
              label="Advance"
              value={humanize(booking.advance?.status ?? 'not_requested')}
              valueTone={booking.advance?.status === 'paid' ? '#65B998' : '#C9A84C'}
            />
            <SideRow
              label="Final payment"
              value={paymentLabel(booking.paymentStatus)}
              valueTone={booking.paymentStatus === 'paid' ? '#65B998' : '#C9A84C'}
            />
          </SidePanel>
        </>
      )}

      {/* ACTIVITY · filter + export */}
      {activeTab === 'activity' && (
        <ActivitySidebarPanels booking={booking} />
      )}
    </div>
  );
}

function SidePanel({
  title,
  right,
  children,
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        background: '#121214',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div
        className="flex items-center justify-between"
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
        }}
      >
        <span className="font-semibold" style={{ fontSize: 13, color: '#F5F2EA' }}>
          {title}
        </span>
        {right && <span style={{ fontSize: 11, color: '#A1A1AC' }}>{right}</span>}
      </div>
      <div style={{ padding: '12px 18px' }}>{children}</div>
    </div>
  );
}

function SideRow({
  label,
  value,
  valueTone,
  valueMono = false,
}: {
  label: string;
  value: string;
  valueTone?: string;
  valueMono?: boolean;
}) {
  return (
    <div className="flex justify-between items-center" style={{ padding: '7px 0' }}>
      <span className="text-[11.5px]" style={{ color: '#A1A1AC' }}>
        {label}
      </span>
      <span
        className={
          valueMono
            ? 'tabular-nums font-mono text-[11.5px]'
            : 'tabular-nums text-[11.5px] font-medium'
        }
        style={{ color: valueTone ?? '#F5F2EA' }}
      >
        {value}
      </span>
    </div>
  );
}

// Couple feedback panel — pulls real chat messages from this booking
function DeliverablesCoupleFeedback({ bookingId }: { bookingId: string }) {
  const [recent, setRecent] = useState<{ from: string; text: string; ago: string }[]>([]);
  useEffect(() => {
    const unsub = onSnapshot(
      query(
        collection(clientDb, 'bookings', bookingId, 'messages'),
        orderBy('sentAt', 'desc'),
        limit(3),
      ),
      (snap) => {
        const items: { from: string; text: string; ago: string }[] = [];
        snap.forEach((d) => {
          const data = d.data();
          if (data.senderRole === 'customer') {
            const at = data.sentAt?.toDate?.() ?? new Date();
            const ms = Date.now() - at.getTime();
            const mins = Math.floor(ms / 60_000);
            const ago =
              mins < 60
                ? `${mins}m`
                : mins < 1440
                  ? `${Math.floor(mins / 60)}h`
                  : `${Math.floor(mins / 1440)}d`;
            items.push({
              from: data.senderName ?? 'Customer',
              text: data.text ?? '',
              ago,
            });
          }
        });
        setRecent(items);
      },
    );
    return () => unsub();
  }, [bookingId]);
  return (
    <SidePanel title="Customer feedback" right={`${recent.length} messages`}>
      {recent.length === 0 ? (
        <p className="text-[11.5px] italic" style={{ color: '#A1A1AC' }}>
          No customer messages yet.
        </p>
      ) : (
        recent.map((m, i) => (
          <div
            key={i}
            className="flex items-start gap-[10px]"
            style={{
              padding: '12px 0',
              borderTop: i > 0 ? '1px solid rgba(255,255,255,0.12)' : 'none',
            }}
          >
            <div
              className="flex items-center justify-center font-bold shrink-0"
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                background: '#B194D4',
                fontSize: 9,
                color: '#fff',
              }}
            >
              {customerInitials(m.from)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between">
                <span className="text-[11.5px] font-semibold" style={{ color: '#F5F2EA' }}>
                  {m.from}
                </span>
                <span className="text-[10px]" style={{ color: '#8A8A95' }}>
                  {m.ago}
                </span>
              </div>
              <div
                className="text-[11.5px] mt-[4px] leading-[1.5]"
                style={{ color: '#A1A1AC' }}
              >
                {m.text}
              </div>
            </div>
          </div>
        ))
      )}
    </SidePanel>
  );
}

// Activity sidebar — Filter + Export
/**
 * Working payment side-actions. These used to be five unwired buttons; each one
 * now performs the job its label promises.
 */
function PaymentQuickActions({ booking }: { booking: BookingRow }) {
  const queryClient = useQueryClient();
  const [showRecord, setShowRecord] = useState(false);

  const total = contractTotalPaise(booking);
  const advancePaid = advancePaidPaise(booking.advance);
  const advanceOpen = booking.advance?.status !== 'paid';
  const balanceOpen = booking.paymentStatus !== 'paid';

  return (
    <>
      <SidePanel title="Quick actions">
        <div className="flex flex-col gap-[6px]">
          <div className="px-[2px] pb-[4px]">
            <RecordCashButton onClick={() => setShowRecord(true)} />
            <p className="text-[11px] mt-2" style={{ color: '#A1A1AC' }}>
              Updates the customer app immediately.
            </p>
          </div>
          <ActionRow
            label="Download receipts (PDF)"
            href={`/api/documents/receipts?parentType=booking&parentId=${booking.id}`}
          />
        </div>
      </SidePanel>

      {showRecord && (
        <RecordPaymentDialog
          parentType="booking"
          parentId={booking.id}
          advanceOpen={advanceOpen}
          advanceAmountPaise={booking.advance?.amount ?? null}
          balanceOpen={balanceOpen}
          balanceAmountPaise={Math.max(0, total - advancePaid)}
          onClose={() => setShowRecord(false)}
          onRecorded={() => {
            void queryClient.invalidateQueries({ queryKey: ['bookings'] });
          }}
        />
      )}
    </>
  );
}

function ActionRow({
  label,
  onClick,
  href,
  disabled,
}: {
  label: string;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
}) {
  const style = {
    padding: '10px 12px',
    background: 'rgba(255,255,255,0.02)',
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: 8,
    fontSize: 11.5,
    color: '#F5F2EA',
    fontWeight: 500,
    opacity: disabled ? 0.5 : 1,
  } as const;

  const chevron = (
    <ChevronDown
      style={{
        color: '#8A8A95',
        transform: 'rotate(-90deg)',
        width: 12,
        height: 12,
      }}
    />
  );

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-between text-left hover:border-gold/25 transition-colors"
        style={style}
      >
        {label}
        {chevron}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex items-center justify-between text-left hover:border-gold/25 transition-colors"
      style={style}
    >
      {label}
      {chevron}
    </button>
  );
}

function ActivitySidebarPanels({ booking }: { booking: BookingRow }) {
  const [copyMessage, setCopyMessage] = useState('');
  // Compute participant counts from activity timestamps
  const counts: Record<string, number> = { all: 0, system: 0, customer: 0, studio: 0, crew: 0 };
  if (booking.createdAt) counts.system++;
  if (booking.quotation?.sentAt) counts.studio++;
  if (booking.quotation?.acceptedAt) counts.customer++;
  if (booking.advance?.requestedAt) counts.studio++;
  if (booking.advance?.paidAt) counts.customer++;
  booking.progress?.history?.forEach(() => counts.crew++);
  booking.album?.history?.forEach(() => counts.studio++);
  booking.diskDelivery?.history?.forEach(() => counts.studio++);
  counts.all = counts.system + counts.customer + counts.studio + counts.crew;

  return (
    <>
      <SidePanel title="Activity by person">
        <div className="flex flex-col gap-[8px]">
          {[
            { l: 'All people', v: counts.all, accent: true },
            { l: 'System', v: counts.system },
            { l: 'Studio', v: counts.studio },
            { l: 'Customer', v: counts.customer },
            { l: 'Crew', v: counts.crew },
          ].map((p, i) => (
            <div
              key={i}
              className="flex justify-between items-center"
              style={{
                padding: '6px 10px',
                background: p.accent ? 'rgba(201,168,76,0.08)' : 'transparent',
                borderRadius: 6,
                border: p.accent
                  ? '1px solid rgba(201,168,76,0.18)'
                  : '1px solid transparent',
              }}
            >
              <span
                className="text-[11.5px]"
                style={{
                  color: p.accent ? '#C9A84C' : '#F5F2EA',
                  fontWeight: p.accent ? 600 : 400,
                }}
              >
                {p.l}
              </span>
              <span
                className="text-[10.5px] tabular-nums font-mono"
                style={{ color: '#A1A1AC' }}
              >
                {p.v}
              </span>
            </div>
          ))}
        </div>
      </SidePanel>

      <SidePanel title="Export">
        <div className="flex flex-col gap-[6px]">
          <ActionRow
            label="Audit log (CSV)"
            onClick={() => downloadAuditCsv(booking)}
          />
          <ActionRow
            label="Copy booking reference"
            onClick={async () => {
              try {
                if (!navigator.clipboard) throw new Error('Unavailable');
                await navigator.clipboard.writeText(shortId(booking.id));
                setCopyMessage('Booking reference copied');
              } catch { setCopyMessage(`Copy this booking reference: ${shortId(booking.id)}`); }
            }}
          />
          {copyMessage && <p role="status" className="text-xs text-gold">{copyMessage}</p>}
        </div>
      </SidePanel>
    </>
  );
}

/** Flattens the booking's milestone timestamps into a CSV the studio can keep. */
function downloadAuditCsv(booking: BookingRow) {
  const rows: [string, string, number][] = [];
  const push = (
    label: string,
    ts?: { toDate?: () => Date } | null,
  ) => {
    if (!ts?.toDate) return;
    const at = ts.toDate();
    // Owner-readable Indian time, sorted by the real instant.
    rows.push([label, at.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }), at.getTime()]);
  };

  push('Booking created', booking.createdAt);
  push('Quotation sent', booking.quotation?.sentAt);
  push('Quotation accepted', booking.quotation?.acceptedAt);
  push('Advance requested', booking.advance?.requestedAt);
  push('Advance paid', booking.advance?.paidAt);
  booking.progress?.history?.forEach((h) =>
    push(`Shoot stage: ${humanize(h.stage)}`, h.at),
  );
  booking.album?.history?.forEach((h) => push(`Album: ${humanize(h.stage)}`, h.at));
  booking.diskDelivery?.history?.forEach((h) =>
    push(`Disk: ${humanize(h.stage)}`, h.at),
  );

  rows.sort((a, b) => a[2] - b[2]);

  const csv = [
    'Event,When (IST)',
    ...rows.map(([label, when]) => `"${label.replace(/"/g, '""')}","${when}"`),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `booking-${shortId(booking.id)}-audit.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Balance payment section — discount + request/edit/cancel ──
function BalancePaymentSection({
  booking,
  onToast,
}: {
  booking: BookingRow;
  onToast: (message: string, type: 'success' | 'error') => void;
}) {
  const queryClient = useQueryClient();
  const totals = useBookingInstallments(booking.id);
  const total = contractTotalPaise(booking);
  const advancePaid = advancePaidPaise(booking.advance);
  // Advance plus paid part payments, so total − received = balance due on screen.
  const received = totals.data ? computeReceived({ advance: booking.advance, installments: totals.data }) : advancePaid;
  const balance = booking.paymentStatus === 'paid' ? 0 : totals.data ? Math.max(0, total - received) : null;
  const discount = (booking.quotation as Record<string, unknown> | undefined)?.discount as
    | { amountPaise: number; reason: string; appliedAt?: unknown }
    | undefined;

  // ── Apply discount form state
  const [discountInput, setDiscountInput] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [applyingDiscount, setApplyingDiscount] = useState(false);
  const [showDiscountForm, setShowDiscountForm] = useState(false);

  async function handleApplyDiscount() {
    const rupees = parseFloat(discountInput);
    if (isNaN(rupees) || rupees <= 0) {
      onToast('Enter a valid discount amount', 'error');
      return;
    }
    if (!discountReason.trim() || discountReason.trim().length < 2) {
      onToast('Reason is required for the audit log', 'error');
      return;
    }
    setApplyingDiscount(true);
    try {
      const out = await callFn<{
        preTotal: number;
        discountAmount: number;
        newTotal: number;
      }>('applyBookingDiscount', {
        bookingId: booking.id,
        amountPaise: Math.round(rupees * 100),
        reason: discountReason.trim(),
      });
      onToast(
        `Discount applied — new total ₹${(out.newTotal / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '')}`,
        'success',
      );
      setShowDiscountForm(false);
      setDiscountInput('');
      setDiscountReason('');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setApplyingDiscount(false);
    }
  }

  return (
    <Section
      title="Balance payment"
      icon={<IndianRupee className="w-3.5 h-3.5" />}
    >
      <div className="space-y-4">
        {/* Summary line */}
        <div
          className="grid studio-money-grid"
          style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}
        >
          <KvBlock
            label="Quotation total"
            value={total ? formatRupees(total) : 'No quote'}
            color="#F5F2EA"
          />
          <KvBlock
            label={received > advancePaid ? 'Received so far' : 'Advance paid'}
            value={formatRupees(received)}
            color="#65B998"
          />
          <KvBlock
            label="Balance due"
            value={balance == null ? '—' : formatRupees(balance)}
            color="#C9A84C"
          />
        </div>

        {/* Existing discount banner */}
        {discount && (
          <div
            className="flex items-center gap-2 text-sm"
            style={{
              padding: '10px 12px',
              background: 'rgba(201,168,76,0.08)',
              border: '1px solid rgba(201,168,76,0.20)',
              borderRadius: 8,
            }}
          >
            <Tag className="w-4 h-4" style={{ color: '#C9A84C' }} />
            <span style={{ color: '#C9A84C' }}>
              Discount applied: {formatRupees(discount.amountPaise)}
            </span>
            <span
              className="text-[11px] ml-auto"
              style={{ color: '#A1A1AC' }}
            >
              {discount.reason}
            </span>
          </div>
        )}

        {/* Discount actions — only when not yet paid */}
        {booking.paymentStatus !== 'paid' && total > 0 && (
          <div>
            {!showDiscountForm ? (
              <button
                type="button"
                onClick={() => setShowDiscountForm(true)}
                className="text-[12px] font-medium flex items-center gap-[6px]"
                style={{
                  padding: '8px 14px',
                  background: 'rgba(201,168,76,0.10)',
                  border: '1px solid rgba(201,168,76,0.22)',
                  borderRadius: 8,
                  color: '#C9A84C',
                }}
              >
                <Tag className="w-[12px] h-[12px]" />
                {discount ? 'Update discount' : 'Apply discount'}
              </button>
            ) : (
              <div className="space-y-2">
                <label
                  className="text-[10px] uppercase tracking-[0.5px] font-semibold block"
                  style={{ color: '#A1A1AC' }}
                >
                  Discount amount (₹)
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <IndianRupee className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                    <input
                      type="number"
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      placeholder="e.g. 5000"
                      max={total / 100}
                      className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg pl-9 pr-4 py-2.5 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
                    />
                  </div>
                </div>
                <input
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  placeholder="Reason (e.g. loyal customer, off-season)"
                  className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-4 py-2.5 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
                />
                <div className="flex gap-2">
                  <button
                    onClick={handleApplyDiscount}
                    disabled={applyingDiscount}
                    className="btn-gold py-2 px-4 text-sm disabled:opacity-50"
                  >
                    {applyingDiscount ? 'Applying…' : 'Apply discount'}
                  </button>
                  <button
                    onClick={() => {
                      setShowDiscountForm(false);
                      setDiscountInput('');
                      setDiscountReason('');
                    }}
                    className="btn-ghost py-2 px-4 text-sm"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Status + actions */}
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-400 w-28">Status</span>
          <span className={paymentStatusColor(booking.paymentStatus)}>
            {bookingPaymentLabel(booking)}
          </span>
        </div>

        {booking.paymentStatus !== 'paid' && balance != null && balance > 0 && (
          <p className="text-[12px]" style={{ color: '#A1A1AC' }}>
            {formatRupees(balance)} remaining. Record the payment from Quick
            actions when the customer pays you (cash or UPI).
          </p>
        )}

        {booking.paymentStatus === 'paid' && (
          <div
            className="flex items-center gap-2 text-sm"
            style={{
              padding: '10px 12px',
              background: 'rgba(62,157,124,0.10)',
              border: '1px solid rgba(62,157,124,0.20)',
              borderRadius: 8,
            }}
          >
            <CheckCircle2 className="w-4 h-4" style={{ color: '#65B998' }} />
            <span style={{ color: '#65B998' }}>
              Paid · {formatRupees(total)}
            </span>
          </div>
        )}
      </div>
    </Section>
  );
}

// ─── Deliverables · top stat row + production pipeline ────
// Progress per delivery item. Disk stages differ from album stages
// (in_studio → queued_for_dispatch → in_transit → delivered_to_customer).
const ALBUM_PROGRESS: Record<string, number> = { not_started: 0, photos_selecting: 10, photos_selected: 20, design_in_progress: 40, printing: 60, shipped: 80, delivered: 100 };
const DISK_PROGRESS: Record<string, number> = { not_started: 0, in_studio: 25, queued_for_dispatch: 50, in_transit: 75, delivered_to_customer: 100, returned: 100 };
function albumProgress(stage: string | null | undefined): number { return ALBUM_PROGRESS[stage ?? 'not_started'] ?? 0; }
function diskProgress(stage: string | null | undefined): number { return DISK_PROGRESS[stage ?? 'not_started'] ?? 0; }

function DeliverablesStatsRow({ booking }: { booking: BookingRow }) {
  // Compute KPIs from existing fields
  const albumStage = booking.album?.stage ?? 'not_started';
  const diskStage = booking.diskDelivery?.stage ?? 'not_started';
  const deliveryStatus = booking.deliveryStatus ?? 'pending';
  const items = [
    { name: 'Photos', stage: deliveryStatus, progress: deliveryStatus === 'released' ? 100 : deliveryStatus === 'uploaded' ? 60 : 0 },
    { name: 'Album', stage: albumStage, progress: albumProgress(albumStage) },
    { name: 'Disk delivery', stage: diskStage, progress: diskProgress(diskStage) },
  ];
  const delivered = items.filter((i) => i.progress === 100).length;
  const inProgress = items.filter((i) => i.progress > 0 && i.progress < 100).length;
  const avgProgress = Math.round(items.reduce((s, i) => s + i.progress, 0) / items.length);

  return (
    <div
      className="grid studio-delivery-stats"
      style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}
    >
      <DStat label="Items" value={items.length} sub={`${delivered} delivered · ${inProgress} in progress`} />
      <DStat label="Avg progress" value={`${avgProgress}%`} sub="across all items" />
      <DStat
        label="Photos status"
        value={humanize(deliveryStatus)}
        sub={booking.paymentStatus === 'paid' ? 'Payment cleared' : 'Balance not cleared yet'}
        valueColor={deliveryStatus === 'released' ? '#65B998' : '#C9A84C'}
      />
      <DStat
        label="Album stage"
        value={humanize(albumStage)}
        sub={booking.album?.trackingNumber ? `Tracking ${booking.album.trackingNumber}` : 'No tracking yet'}
      />
    </div>
  );
}

function DStat({
  label,
  value,
  sub,
  valueColor,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
  valueColor?: string;
}) {
  return (
    <div
      style={{
        background: '#121214',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 12,
        padding: '18px',
      }}
    >
      <div
        className="font-semibold uppercase tracking-[0.5px]"
        style={{ fontSize: 10.5, color: '#A1A1AC' }}
      >
        {label}
      </div>
      <div
        className="font-display tabular-nums tracking-[-0.5px]"
        style={{
          fontSize: 22,
          fontWeight: 600,
          marginTop: 10,
          color: valueColor ?? '#F5F2EA',
        }}
      >
        {value}
      </div>
      {sub && (
        <div className="text-[10.5px] mt-[4px]" style={{ color: '#A1A1AC' }}>
          {sub}
        </div>
      )}
    </div>
  );
}

function DeliverablesPipeline({ booking }: { booking: BookingRow }) {
  type Row = { item: string; source: string; stage: string; tone: 'gold' | 'green' | 'mute' | 'blue'; progress: number; eta: string };
  const rows: Row[] = [
    {
      item: 'Photos',
      source: booking.cameraCount
        ? `${booking.cameraCount}-camera coverage`
        : 'Single camera coverage',
      stage:
        booking.deliveryStatus === 'released'
          ? 'Delivered'
          : booking.deliveryStatus === 'uploaded'
            ? 'In review'
            : 'Queued',
      tone:
        booking.deliveryStatus === 'released'
          ? 'green'
          : booking.deliveryStatus === 'uploaded'
            ? 'gold'
            : 'mute',
      progress:
        booking.deliveryStatus === 'released'
          ? 100
          : booking.deliveryStatus === 'uploaded'
            ? 60
            : 0,
      eta: booking.deliveryStatus === 'released' ? 'Done' : '—',
    },
    {
      item: 'Album',
      source: 'Printed album',
      stage: humanize(booking.album?.stage ?? 'not_started'),
      tone: booking.album?.stage === 'delivered' ? 'green' : booking.album?.stage && booking.album.stage !== 'not_started' ? 'gold' : 'mute',
      progress: albumProgress(booking.album?.stage),
      eta: booking.album?.trackingNumber ? `Tracking ${booking.album.trackingNumber}` : '—',
    },
    {
      item: 'Disk delivery',
      source: 'Physical hard disk',
      stage: humanize(booking.diskDelivery?.stage ?? 'not_started'),
      tone:
        diskProgress(booking.diskDelivery?.stage) === 100
          ? 'green'
          : booking.diskDelivery?.stage
            ? 'blue'
            : 'mute',
      progress: diskProgress(booking.diskDelivery?.stage),
      eta: booking.diskDelivery?.trackingNumber
        ? `Tracking ${booking.diskDelivery.trackingNumber}`
        : '—',
    },
  ];
  const tones: Record<Row['tone'], { bg: string; fg: string }> = {
    gold: { bg: 'rgba(201,168,76,0.12)', fg: '#C9A84C' },
    green: { bg: 'rgba(62,157,124,0.12)', fg: '#65B998' },
    blue: { bg: 'rgba(122,168,232,0.12)', fg: '#8DB7EE' },
    mute: { bg: 'rgba(255,255,255,0.05)', fg: '#A1A1AC' },
  };
  return (
    <div
      className="studio-production-pipeline"
      style={{
        background: '#121214',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div
        className="flex items-center justify-between"
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
        }}
      >
        <div className="font-semibold" style={{ fontSize: 13, color: '#F5F2EA' }}>
          Production pipeline
        </div>
        <span style={{ fontSize: 11, color: '#A1A1AC' }}>
          {rows.filter((r) => r.progress === 100).length} of {rows.length} delivered
        </span>
      </div>
      <div
        className="grid items-center studio-production-header"
        style={{
          gridTemplateColumns: '2fr 1.4fr 1fr 1.6fr 100px',
          padding: '10px 18px',
          fontSize: 10,
          color: '#8A8A95',
          letterSpacing: '0.5px',
          textTransform: 'uppercase',
          fontWeight: 600,
          borderBottom: '1px solid rgba(255,255,255,0.12)',
        }}
      >
        <div>Item</div>
        <div>Source</div>
        <div>Stage</div>
        <div>Progress</div>
        <div>Detail</div>
      </div>
      {rows.map((r, i) => (
        <div
          key={r.item}
          className="grid items-center studio-production-row"
          style={{
            gridTemplateColumns: '2fr 1.4fr 1fr 1.6fr 100px',
            padding: '14px 18px',
            borderBottom: i < rows.length - 1 ? '1px solid rgba(255,255,255,0.12)' : 'none',
          }}
        >
          <div className="text-[12.5px] font-medium" style={{ color: '#F5F2EA' }}>
            {r.item}
          </div>
          <div data-label="Source" className="text-[11px]" style={{ color: '#A1A1AC' }}>
            {r.source}
          </div>
          <div data-label="Stage">
            <span
              className="text-[10.5px] font-medium"
              style={{
                padding: '3px 8px',
                borderRadius: 4,
                background: tones[r.tone].bg,
                color: tones[r.tone].fg,
              }}
            >
              {r.stage}
            </span>
          </div>
          <div data-label="Progress" className="flex flex-wrap items-center gap-[10px]">
            <div
              className="flex-1 h-[5px] rounded overflow-hidden"
              style={{ background: 'rgba(255,255,255,0.12)' }}
            >
              <div
                className="h-full rounded"
                style={{
                  width: `${r.progress}%`,
                  background: r.progress === 100 ? '#65B998' : '#C9A84C',
                }}
              />
            </div>
            <span
              className="text-[10.5px] tabular-nums"
              style={{ color: '#A1A1AC', minWidth: 30, textAlign: 'right' }}
            >
              {r.progress}%
            </span>
          </div>
          <div data-label="Tracking" className="text-[11px]" style={{ color: '#A1A1AC' }}>
            {r.eta}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Payments · big 3-number summary row ──────────────
function PaymentsSummaryRow({ booking }: { booking: BookingRow }) {
  const { data: installments = [], isLoading, isError, refetch } = useBookingInstallments(booking.id);
  const total = contractTotalPaise(booking);
  const hasQuote = total > 0 || ['sent', 'accepted', 'rejected', 'revised'].includes(booking.quotation?.status ?? 'draft');
  const received = booking.paymentStatus === 'paid' ? total : computeReceived({
    advance: booking.advance,
    installments,
  });
  const outstanding = Math.max(0, total - received);
  const eventDate = booking.eventDate?.toDate?.();
  const daysToEvent = eventDate
    ? Math.ceil((eventDate.getTime() - Date.now()) / 86400000)
    : null;
  const dueLabel = !hasQuote
    ? 'Quote pending'
    : total === 0
      ? 'No payment due'
      : outstanding === 0
        ? 'All paid'
        : daysToEvent != null && daysToEvent < 0
          ? `Overdue · ${Math.abs(daysToEvent)} days`
          : daysToEvent != null
            ? `Due in ${daysToEvent} days`
            : 'Due TBD';
  if (isError) return <LoadError subject="payment totals" retry={() => { void refetch(); }} />;
  if (isLoading) return <p role="status" className="text-sm text-gray-400">Loading payment totals…</p>;
  return (
    <div
      style={{
        background: '#121214',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div
        className="grid studio-money-grid"
        style={{
          padding: '20px 24px',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 24,
        }}
      >
        <div>
          <div
            className="font-semibold uppercase tracking-[0.5px]"
            style={{ fontSize: 10.5, color: '#A1A1AC' }}
          >
            Contract value
          </div>
          <div
            className="font-display font-semibold tracking-[-0.5px] tabular-nums"
            style={{ fontSize: 30, marginTop: 8, color: '#F5F2EA' }}
          >
            {hasQuote ? formatRupees(total) : 'No quote'}
          </div>
        </div>
        <div>
          <div
            className="font-semibold uppercase tracking-[0.5px]"
            style={{ fontSize: 10.5, color: '#A1A1AC' }}
          >
            Received
          </div>
          <div
            className="font-display font-semibold tracking-[-0.5px] tabular-nums"
            style={{ fontSize: 30, marginTop: 8, color: '#65B998' }}
          >
            {formatRupees(received)}
          </div>
          <div className="text-[11px] mt-[4px]" style={{ color: '#A1A1AC' }}>
            {total > 0
              ? `${Math.round((received / total) * 100)}% of contract`
              : '—'}
          </div>
        </div>
        <div>
          <div
            className="font-semibold uppercase tracking-[0.5px]"
            style={{ fontSize: 10.5, color: '#A1A1AC' }}
          >
            Outstanding
          </div>
          <div
            className="font-display font-semibold tracking-[-0.5px] tabular-nums"
            style={{ fontSize: 30, marginTop: 8, color: '#C9A84C' }}
          >
            {hasQuote ? formatRupees(outstanding) : '—'}
          </div>
          <div className="text-[11px] mt-[4px]" style={{ color: '#C9A84C' }}>
            {dueLabel}
          </div>
        </div>
      </div>
      <div style={{ padding: '0 24px 20px' }}>
        <div
          className="h-[8px] rounded overflow-hidden flex"
          style={{ background: 'rgba(255,255,255,0.12)' }}
        >
          <div
            style={{
              height: '100%',
              width: total > 0 ? `${Math.min(100, (received / total) * 100)}%` : '0%',
              background: '#65B998',
            }}
          />
          <div
            style={{
              height: '100%',
              width:
                total > 0
                  ? `${Math.max(0, 100 - Math.min(100, (received / total) * 100))}%`
                  : '0%',
              background: 'rgba(201,168,76,0.6)',
            }}
          />
        </div>
        <div
          className="flex justify-between mt-[8px] text-[10px]"
          style={{ color: '#A1A1AC' }}
        >
          <span>Booking</span>
          <span>Pre-shoot</span>
          <span>Pre-event</span>
          <span style={{ color: '#C9A84C' }}>Final balance</span>
        </div>
      </div>
    </div>
  );
}

// ─── Activity timeline (compiled from booking-level timestamps) ──
function ActivityTimelineSection({ booking }: { booking: BookingRow }) {
  type Item = { ts: Date; tone: 'gold' | 'green' | 'mute' | 'red'; who: string; what: string; sub?: string };
  const items: Item[] = [];
  const created = booking.createdAt?.toDate?.();
  if (created) {
    items.push({
      ts: created,
      tone: 'gold',
      who: 'System',
      what: 'created booking',
      sub: `${SERVICE_LABELS[booking.serviceType] || booking.serviceType}`,
    });
  }
  if (booking.quotation?.sentAt) {
    items.push({
      ts: booking.quotation.sentAt.toDate(),
      tone: 'gold',
      who: 'Studio',
      what: 'sent quotation',
      sub: booking.quotation.totalAmount
        ? formatRupees(booking.quotation.totalAmount)
        : undefined,
    });
  }
  if (booking.quotation?.acceptedAt) {
    items.push({
      ts: booking.quotation.acceptedAt.toDate(),
      tone: 'green',
      // "Customer agreed" from the studio stores acceptedBy: 'studio'.
      who: (booking.quotation as { acceptedBy?: string }).acceptedBy === 'studio' ? 'Studio' : 'Customer',
      what: (booking.quotation as { acceptedBy?: string }).acceptedBy === 'studio' ? 'marked quote accepted (customer agreed)' : 'accepted quotation',
    });
  }
  if (booking.advance?.requestedAt) {
    items.push({
      ts: booking.advance.requestedAt.toDate(),
      tone: 'gold',
      who: 'Studio',
      what: 'requested advance',
      sub: booking.advance.amount ? formatRupees(booking.advance.amount) : undefined,
    });
  }
  if (booking.advance?.paidAt) {
    items.push({
      ts: booking.advance.paidAt.toDate(),
      tone: 'green',
      who: (booking.advance as { offlineMethod?: string }).offlineMethod ? 'Studio' : 'Customer',
      what: (booking.advance as { offlineMethod?: string }).offlineMethod === 'upi' ? 'recorded advance (UPI)' : (booking.advance as { offlineMethod?: string }).offlineMethod ? 'recorded advance (cash)' : 'paid advance',
      sub: booking.advance.paidAmount
        ? formatRupees(booking.advance.paidAmount)
        : undefined,
    });
  }
  // progress.history entries
  booking.progress?.history?.forEach((h) => {
    const at = h.at?.toDate?.();
    if (!at) return;
    items.push({
      ts: at,
      tone: 'mute',
      who: h.byUid && h.byUid === booking.assignedPhotographerId ? 'Crew' : 'Studio',
      what: 'updated stage',
      sub: humanize(h.stage),
    });
  });
  // album / disk
  booking.album?.history?.forEach((h) => {
    const at = h.at?.toDate?.();
    if (!at) return;
    items.push({
      ts: at,
      tone: 'mute',
      who: 'Studio',
      what: 'album stage',
      sub: humanize(h.stage),
    });
  });
  booking.diskDelivery?.history?.forEach((h) => {
    const at = h.at?.toDate?.();
    if (!at) return;
    items.push({
      ts: at,
      tone: 'mute',
      who: 'Studio',
      what: 'disk lifecycle',
      sub: humanize(h.stage),
    });
  });
  if (booking.updatedAt) {
    items.push({
      ts: booking.updatedAt.toDate(),
      tone: 'mute',
      who: 'System',
      what: 'last updated',
    });
  }
  items.sort((a, b) => b.ts.getTime() - a.ts.getTime());

  // Group by date
  const groups: { d: string; items: Item[] }[] = [];
  for (const it of items) {
    const d = it.ts.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    let g = groups.find((x) => x.d === d);
    if (!g) {
      g = { d, items: [] };
      groups.push(g);
    }
    g.items.push(it);
  }

  const dotColor = { gold: '#C9A84C', green: '#65B998', mute: 'rgba(255,255,255,0.12)', red: '#E38178' };
  return (
    <Section title="Audit timeline" icon={<ClipboardList className="w-3.5 h-3.5" />}>
      {groups.length === 0 ? (
        <p className="text-sm text-gray-500 italic">No activity yet.</p>
      ) : (
        groups.map((g, gi) => (
          <div key={gi} style={{ marginBottom: gi < groups.length - 1 ? 22 : 0 }}>
            <div
              className="font-semibold uppercase tracking-[0.5px]"
              style={{ fontSize: 10.5, color: '#8A8A95', marginBottom: 10 }}
            >
              {g.d}
            </div>
            <div className="relative" style={{ paddingLeft: 18 }}>
              <div
                className="absolute"
                style={{
                  left: 5,
                  top: 6,
                  bottom: 6,
                  width: 1,
                  background: 'rgba(255,255,255,0.12)',
                }}
              />
              {g.items.map((a, i) => (
                <div
                  key={i}
                  className="grid items-start relative"
                  style={{
                    gridTemplateColumns: '1fr 60px',
                    gap: 12,
                    paddingBottom: 14,
                  }}
                >
                  <div
                    className="absolute rounded-full"
                    style={{
                      left: -18,
                      top: 4,
                      width: 11,
                      height: 11,
                      background: '#0A0A0B',
                      border: `2px solid ${dotColor[a.tone]}`,
                    }}
                  />
                  <div>
                    <div className="text-[12px]">
                      <span className="font-semibold" style={{ color: '#F5F2EA' }}>
                        {a.who}
                      </span>
                      <span style={{ color: '#A1A1AC' }}> {a.what}</span>
                    </div>
                    {a.sub && (
                      <div
                        className="text-[10.5px] mt-[3px]"
                        style={{ color: '#8A8A95' }}
                      >
                        {a.sub}
                      </div>
                    )}
                  </div>
                  <div
                    className="font-mono tabular-nums text-right"
                    style={{ fontSize: 10, color: '#8A8A95' }}
                  >
                    {a.ts.toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </Section>
  );
}

// ─── Quotation Builder ─────────────────────────────────────
function QuotationSection({
  booking,
  onToast,
}: {
  booking: BookingRow;
  onToast: (m: string, t: 'success' | 'error') => void;
}) {
  const queryClient = useQueryClient();
  const quotation = booking.quotation;
  const currentDiscountPaise = (quotation as unknown as { discount?: { amountPaise?: number } | null } | undefined)?.discount?.amountPaise ?? 0;
  const status = quotation?.status ?? 'draft';
  const isLocked = status === 'accepted';

  type EditableLine = { label: string; rupees: string };
  const initialLines = (): EditableLine[] => {
    const lines = quotation?.lineItems;
    if (lines && lines.length > 0) {
      return lines.map((li) => ({
        label: li.label,
        rupees: String(paiseToRupees(li.amount)),
      }));
    }
    return [{ label: '', rupees: '' }];
  };

  const [lines, setLines] = useState<EditableLine[]>(initialLines);
  const [notes, setNotes] = useState(quotation?.notes ?? '');
  const [sending, setSending] = useState(false);

  // Re-sync local edit state if booking is reloaded from a different ID/version.
  useEffect(() => {
    if (status === 'accepted') {
      setLines(initialLines());
      setNotes(quotation?.notes ?? '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booking.id, quotation?.version]);

  const totalPaise = useMemo(() => {
    return lines.reduce((sum, l) => {
      const r = parseFloat(l.rupees);
      if (isNaN(r) || r < 0) return sum;
      return sum + rupeesToPaise(r);
    }, 0);
  }, [lines]);

  const canSend =
    !sending &&
    !isLocked &&
    lines.length > 0 &&
    lines.every((l) => l.label.trim().length > 0 && parseFloat(l.rupees) >= 0) &&
    totalPaise > 0;

  const updateLine = (idx: number, patch: Partial<EditableLine>) => {
    setLines((arr) => arr.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };
  const addLine = () => setLines((arr) => [...arr, { label: '', rupees: '' }]);
  const removeLine = (idx: number) =>
    setLines((arr) => (arr.length === 1 ? arr : arr.filter((_, i) => i !== idx)));

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      await callFn('sendBookingQuotation', {
        bookingId: booking.id,
        notes: notes.trim(),
        lineItems: lines
          .filter((l) => l.label.trim().length > 0)
          .map((l) => ({
            label: l.label.trim(),
            amount: rupeesToPaise(parseFloat(l.rupees)),
          })),
      });
      onToast(
        status === 'sent'
          ? 'Quotation revised & resent'
          : 'Quotation sent to customer',
        'success',
      );
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err: unknown) {
      const e = err as { message?: string };
      onToast(e?.message || 'Failed to send quotation', 'error');
    } finally {
      setSending(false);
    }
  };

  const statusBadge = (() => {
    const map: Record<QuotationStatus, string> = {
      draft: 'bg-gray-500/20 text-gray-300',
      sent: 'bg-amber-500/20 text-amber-300',
      accepted: 'bg-emerald-500/20 text-emerald-300',
      rejected: 'bg-red-500/20 text-red-300',
      revised: 'bg-amber-500/20 text-amber-300',
    };
    return (
      <span className={cn('px-2 py-0.5 rounded text-[11px] capitalize', map[status])}>
        {status}
      </span>
    );
  })();

  return (
    <Section title="Quotation" icon={<FileSignature className="w-3.5 h-3.5" />}>
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-500 uppercase tracking-wider">
            Status
          </span>
          {statusBadge}
        </div>



        {isLocked && quotation && (
          <div className="space-y-2 text-sm">
            {(quotation.lineItems ?? []).map((li, i) => (
              <div
                key={i}
                className="flex items-center justify-between bg-[#0F0F17] rounded-lg px-3 py-2 border border-[#2A2A3A]/60"
              >
                <span className="text-gray-200">{li.label}</span>
                <span className="text-gold tabular-nums">
                  {formatRupees(li.amount)}
                </span>
              </div>
            ))}
            {currentDiscountPaise > 0 && (
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-gray-400">Discount</span>
                <span className="text-emerald-300 tabular-nums">−{formatRupees(currentDiscountPaise)}</span>
              </div>
            )}
            <div className="flex items-center justify-between pt-2 border-t border-[#2A2A3A]/60">
              <span className="text-sm text-gray-400">Total</span>
              <span className="text-base font-semibold text-gold tabular-nums">
                {formatRupees(quotation.totalAmount ?? 0)}
              </span>
            </div>
            {quotation.acceptedAt && (
              <p className="text-[11px] text-emerald-400 mt-1">
                Accepted on {formatDateTime(quotation.acceptedAt)}
              </p>
            )}
          </div>
        )}

        {!isLocked && (
          <>
            <div className="space-y-2">
              {lines.map((l, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2"
                >
                  <input
                    placeholder="Description (e.g. Coverage, Album, Travel)"
                    value={l.label}
                    onChange={(e) => updateLine(idx, { label: e.target.value })}
                    className="flex-1 bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50"
                  />
                  <div className="relative w-28 shrink-0">
                    <IndianRupee className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500" />
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={l.rupees}
                      onChange={(e) => updateLine(idx, { rupees: e.target.value })}
                      className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg pl-7 pr-2 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50 tabular-nums"
                    />
                  </div>
                  <button
                    onClick={() => removeLine(idx)}
                    disabled={lines.length === 1}
                    className="p-2 rounded-lg text-gray-500 hover:text-red-400 disabled:opacity-30"
                    title="Remove line"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <button
              onClick={addLine}
              className="flex items-center gap-1.5 text-xs text-gold hover:text-gold-light transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add line item
            </button><button type="button" onClick={()=>setLines(current=>[...current,{label:'Travel',rupees:''}])} className="text-xs text-gold underline">Add client travel charge</button><p className="text-xs text-gray-500">Travel charges belong in the client quotation. Record studio travel costs separately in Operations.</p>

            <textarea
              placeholder="Notes for the customer (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50 min-h-[60px]"
            />

            <div className="flex items-center justify-between pt-2 border-t border-[#2A2A3A]/60">
              <span className="text-sm text-gray-400">Total</span>
              <span className="text-base font-semibold text-gold tabular-nums">
                {formatRupees(totalPaise)}
              </span>
            </div>

            {status === 'sent' && currentDiscountPaise ? (
              <p className="text-[11px] text-amber-400">
                The current {formatRupees(currentDiscountPaise)} discount is removed when you send a new version. Apply it again after sending if it still applies.
              </p>
            ) : null}

            <button
              onClick={handleSend}
              disabled={!canSend}
              className="btn-gold py-2.5 px-5 text-sm flex items-center gap-2 w-full justify-center disabled:opacity-40"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Sending…
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  {status === 'sent' ? 'Revise & Resend' : 'Send Quotation'}
                </>
              )}
            </button>

            {status === 'sent' && quotation?.sentAt && (
              <p className="text-[11px] text-amber-400">
                Sent on {formatDateTime(quotation.sentAt)} — awaiting customer.
              </p>
            )}
          </>
        )}
      </div>
    </Section>
  );
}

// ─── Advance Builder ───────────────────────────────────────
function AdvanceSection({
  booking,
  onToast,
}: {
  booking: BookingRow;
  onToast: (m: string, t: 'success' | 'error') => void;
}) {
  const queryClient = useQueryClient();
  const quotation = booking.quotation;
  const advance = booking.advance;
  const advanceStatus = advance?.status ?? 'not_requested';
  const quotationAccepted = quotation?.status === 'accepted';

  const [percentage, setPercentage] = useState<number>(advance?.percentage ?? 30);
  // Pre-fill from Settings → "Default advance percentage" until the owner picks one.
  const touchedPercentage = useRef(advance?.percentage != null);
  useEffect(() => {
    if (touchedPercentage.current) return;
    let active = true;
    getDoc(doc(clientDb, 'settings', 'studio')).then(snapshot => {
      const pct = Number(snapshot.data()?.defaultAdvancePct);
      if (active && !touchedPercentage.current && Number.isInteger(pct) && pct >= 1 && pct <= 100) setPercentage(pct);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const [requesting, setRequesting] = useState(false);
  const [agreeing, setAgreeing] = useState(false);

  const computedAmount = useMemo(() => {
    const total = quotation?.totalAmount ?? 0;
    return Math.round((total * percentage) / 100);
  }, [percentage, quotation?.totalAmount]);

  const handleRequest = async () => {
    if (!quotationAccepted || percentage < 1 || percentage > 100) return;
    setRequesting(true);
    try {
      await callFn('setBookingAdvance', { bookingId: booking.id, percentage });
      onToast(`Advance set (${percentage}%)`, 'success');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err: unknown) {
      const e = err as { message?: string };
      onToast(e?.message || 'Failed to set the advance', 'error');
    } finally {
      setRequesting(false);
    }
  };

  const quoteAwaiting = quotation?.status === 'sent' || quotation?.status === 'revised';
  const markAgreed = async () => {
    if (!window.confirm(`Record that ${booking.customerName ?? 'the customer'} agreed to this quotation in person or by phone?`)) return;
    setAgreeing(true);
    try {
      await callFn('acceptBookingQuotation', { bookingId: booking.id, expectedVersion: quotation?.version ?? 0 });
      onToast('Quote marked as accepted', 'success');
      await queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Could not record the agreement.', 'error');
    } finally {
      setAgreeing(false);
    }
  };

  if (!quotationAccepted) {
    return (
      <Section title="Advance Payment" icon={<Wallet className="w-3.5 h-3.5" />}>
        <p className="text-sm text-gray-500 italic flex items-center gap-2">
          <Lock className="w-3.5 h-3.5" />
          {quoteAwaiting
            ? 'The quote must be accepted first — by the customer in the app, or by you with “Customer agreed”.'
            : 'Send the quote first. Once the customer accepts it, you can set the advance here.'}
        </p>
        {quoteAwaiting && (
          <button type="button" disabled={agreeing} onClick={() => void markAgreed()} className="btn-gold mt-3 disabled:opacity-50">
            {agreeing ? 'Saving…' : 'Customer agreed'}
          </button>
        )}
      </Section>
    );
  }

  if (advanceStatus === 'paid') {
    return (
      <Section title="Advance Payment" icon={<Wallet className="w-3.5 h-3.5" />}>
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2 text-emerald-400">
            <Unlock className="w-4 h-4" />
            <span>Dashboard unlocked — advance received</span>
          </div>
          <InfoRow
            label="Percentage"
            value={`${advance?.percentage ?? '—'}%`}
          />
          <InfoRow
            label="Amount"
            value={
              <span className="text-emerald-400 tabular-nums">
                {formatRupees(advance?.paidAmount ?? advance?.amount ?? 0)}
              </span>
            }
          />
          {advance?.paidAt && (
            <InfoRow
              label="Paid"
              value={formatDate(advance.paidAt)}
            />
          )}
        </div>
      </Section>
    );
  }

  if (advanceStatus === 'requested') {
    return (
      <Section title="Advance Payment" icon={<Wallet className="w-3.5 h-3.5" />}>
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2 text-amber-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Awaiting payment (cash or UPI)</span>
          </div>
          <InfoRow
            label="Percentage"
            value={`${advance?.percentage ?? '—'}%`}
          />
          <InfoRow
            label="Amount"
            value={
              <span className="text-gold tabular-nums">
                {formatRupees(advance?.amount ?? 0)}
              </span>
            }
          />
          {advance?.requestedAt && (
            <InfoRow
              label="Requested"
              value={formatDateTime(advance.requestedAt)}
            />
          )}
        </div>
      </Section>
    );
  }

  // not_requested
  return (
    <Section title="Advance Payment" icon={<Wallet className="w-3.5 h-3.5" />}>
      <div className="space-y-3">
        <p className="text-xs text-gray-500 uppercase tracking-wider">
          Advance percentage
        </p>
        <div className="flex flex-wrap gap-2">
          {[10, 20, 30, 40, 50].map((p) => {
            const active = percentage === p;
            return (
              <button
                key={p}
                onClick={() => { touchedPercentage.current = true; setPercentage(p); }}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-medium border transition-colors',
                  active
                    ? 'bg-gold text-black border-gold'
                    : 'border-[#2A2A3A] text-gray-300 hover:border-gold/40',
                )}
              >
                {p}%
              </button>
            );
          })}
          <input
            type="number"
            min={1}
            max={100}
            value={percentage}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (!isNaN(v)) { touchedPercentage.current = true; setPercentage(Math.min(100, Math.max(1, v))); }
            }}
            className="w-20 bg-[#121214] border border-[#2A2A3A] rounded-lg px-2 py-1.5 text-xs text-[#F5F2EA] outline-none focus:border-gold/50 text-center"
          />
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-[#2A2A3A]/60">
          <span className="text-sm text-gray-400">Advance amount</span>
          <span className="text-base font-semibold text-gold tabular-nums">
            {formatRupees(computedAmount)}
          </span>
        </div>

        <button
          onClick={handleRequest}
          disabled={requesting}
          className="btn-gold py-2.5 px-5 text-sm flex items-center gap-2 w-full justify-center disabled:opacity-40"
        >
          {requesting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Setting…
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              Set advance ({percentage}%)
            </>
          )}
        </button>
      </div>
    </Section>
  );
}

// ─── Reusable Section ──────────────────────────────────────
function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-[#121214]/60 rounded-xl p-4 border border-[#2A2A3A]/60">
      <h4 className="flex items-center gap-2 text-xs font-semibold text-gold uppercase tracking-wider mb-3">
        {icon}
        {title}
      </h4>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function InfoRow({
  label,
  value,
  capitalize: cap,
}: {
  label: string;
  value: React.ReactNode;
  capitalize?: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="text-sm text-gray-400 w-28 shrink-0">{label}</span>
      <span className={cn('text-sm text-[#F5F2EA]', cap && 'capitalize')}>
        {value || '—'}
      </span>
    </div>
  );
}

// ─── Overview: Live event hero (top of Overview tab) ──────
function OverviewLiveCard({ booking }: { booking: BookingRow }) {
  const isLive = booking.status === 'in_progress';
  const status = statusLabel(booking.status);
  const eventDate = booking.eventDate?.toDate?.();
  const start = eventDate
    ? eventDate.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';
  const cardBg = isLive ? 'rgba(62,157,124,0.06)' : 'rgba(255,255,255,0.025)';
  const borderColor = isLive ? 'rgba(62,157,124,0.25)' : 'rgba(255,255,255,0.12)';
  const stageLabel = booking.progress?.stage
    ? humanize(booking.progress.stage)
    : status ?? '—';
  return (
    <div
      style={{
        background: cardBg,
        border: `1px solid ${borderColor}`,
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div
        className="studio-live-card-header flex items-center justify-between flex-wrap gap-3"
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
        }}
      >
        <div className="flex items-center gap-[8px]">
          <span
            className="rounded-full"
            style={{
              width: 6,
              height: 6,
              background: isLive ? '#65B998' : '#A1A1AC',
              boxShadow: isLive ? '0 0 6px rgba(62,157,124,0.6)' : 'none',
            }}
          />
          <span
            className="font-semibold"
            style={{ fontSize: 13, color: '#F5F2EA' }}
          >
            {isLive ? 'Live now' : 'Status'} · {SERVICE_LABELS[booking.serviceType] || booking.serviceType}
          </span>
        </div>
        <span style={{ fontSize: 11, color: '#A1A1AC' }}>
          {eventDate
            ? `${start} · ${booking.eventLocation || '—'}`
            : booking.eventLocation || '—'}
        </span>
      </div>
      <div
        className="grid studio-detail-stats"
        style={{
          padding: '16px 18px',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 14,
        }}
      >
        <KvBlock
          label="Crew"
          value={booking.assignedPhotographerName ? '1 / 1' : '0 / 1'}
          color={booking.assignedPhotographerName ? '#65B998' : '#D89D5C'}
        />
        <KvBlock
          label="Cameras"
          value={booking.cameraCount ? String(booking.cameraCount) : '—'}
          color="#C9A84C"
        />
        <KvBlock
          label="Status"
          value={stageLabel}
          color="#C9A84C"
        />
        <KvBlock
          label="Payment"
          value={bookingPaymentLabel(booking)}
          color={
            booking.paymentStatus === 'paid'
              ? '#65B998'
              : booking.paymentStatus === 'requested'
                ? '#D89D5C'
                : '#A1A1AC'
          }
        />
      </div>
    </div>
  );
}

function KvBlock({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div>
      <div
        className="font-semibold uppercase tracking-[0.4px]"
        style={{ fontSize: 10.5, color: '#A1A1AC' }}
      >
        {label}
      </div>
      <div
        className="font-display tabular-nums mt-[6px]"
        style={{ fontSize: 16, fontWeight: 600, color }}
      >
        {value}
      </div>
    </div>
  );
}

// ─── Overview: Stage timeline (uses progress.history) ──────
function OverviewStageTimeline({ booking }: { booking: BookingRow }) {
  const order = PROGRESS_STAGE_ORDER as readonly string[];
  const current = booking.progress?.stage;
  const idx = current ? order.indexOf(current) : -1;
  return (
    <div
      style={{
        background: '#121214',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div
        className="flex items-center justify-between"
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
        }}
      >
        <div className="font-semibold" style={{ fontSize: 13, color: '#F5F2EA' }}>
          Event timeline
        </div>
        <span style={{ fontSize: 11, color: '#A1A1AC' }}>
          {idx >= 0 ? `Stage ${idx + 1} of ${order.length}` : 'Not started'}
        </span>
      </div>
      <div style={{ padding: '14px 18px' }}>
        {order.map((stage, i) => {
          const done = i < idx;
          const live = i === idx;
          return (
            <div
              key={stage}
              className="grid items-center"
              style={{
                gridTemplateColumns: '24px 1fr auto',
                gap: 12,
                padding: '8px 0',
                borderTop: i > 0 ? '1px solid rgba(255,255,255,0.12)' : 'none',
              }}
            >
              <div
                className="flex items-center justify-center"
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 9,
                  background: done ? '#C9A84C' : 'transparent',
                  border: live
                    ? '2px solid #65B998'
                    : done
                      ? 'none'
                      : '1.5px solid rgba(255,255,255,0.12)',
                }}
              >
                {done && (
                  <CheckCircle2 className="w-[9px] h-[9px]" style={{ color: '#1a1408' }} />
                )}
                {live && (
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      background: '#65B998',
                    }}
                  />
                )}
              </div>
              <div
                className="text-[12px]"
                style={{
                  color: live ? '#F5F2EA' : i > idx ? '#A1A1AC' : '#F5F2EA',
                  fontWeight: live ? 600 : 500,
                }}
              >
                {humanize(stage)}
              </div>
              <div>
                {done && (
                  <span
                    className="text-[10.5px] font-medium"
                    style={{ color: '#65B998' }}
                  >
                    Done
                  </span>
                )}
                {live && (
                  <span
                    className="text-[10.5px] font-medium"
                    style={{ color: '#C9A84C' }}
                  >
                    Live
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Hero KPI tile (workspace hero) ────────────────────────
function HeroKPI({
  label,
  value,
  color,
  big = false,
}: {
  label: string;
  value: string;
  color: string;
  big?: boolean;
}) {
  return (
    <div className="text-right">
      <div
        className="font-semibold uppercase tracking-[0.5px]"
        style={{ fontSize: 9.5, color: '#A1A1AC' }}
      >
        {label}
      </div>
      <div
        className="font-display tabular-nums mt-[4px]"
        style={{
          fontSize: big ? 22 : 17,
          fontWeight: 600,
          color,
        }}
      >
        {value}
      </div>
    </div>
  );
}

// ─── Real-time Chat ────────────────────────────────────────
function ChatSection({
  bookingId,
  adminUid,
}: {
  bookingId: string;
  adminUid: string | null | undefined;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  useEffect(() => {
    setLoadError(false);
    const q = query(
      collection(clientDb, 'bookings', bookingId, 'messages'),
      orderBy('sentAt', 'asc'),
    );
    const unsub = onSnapshot(q, (snap) => {
      setMessages(
        snap.docs.map((d) => ({ id: d.id, ...d.data() } as Message)),
      );
      setTimeout(
        () => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }),
        100,
      );
    }, () => setLoadError(true));
    return () => unsub();
  }, [bookingId, loadAttempt]);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    if (!adminUid) {
      setSendError('Not signed in');
      return;
    }
    const msg = text.trim();
    setSending(true);
    setSendError(null);

    try {
      await callFn('sendStudioMessage', {
        parentType: 'booking',
        parentId: bookingId,
        text: msg,
      });
      // Only clear input on success so users never silently lose typed text.
      setText(current => current.trim() === msg ? '' : current);
    } catch {
      setSendError('Could not send — please try again');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col h-full">
      {loadError && <div role="alert" className="p-3 text-sm text-red-300">Could not load messages. <button type="button" className="underline" onClick={() => setLoadAttempt(value => value + 1)}>Try again</button></div>}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {!loadError && messages.length === 0 && (
          <div className="text-center mt-12">
            <MessageSquare className="w-10 h-10 text-gray-600 mx-auto mb-3" />
            <p className="text-sm text-gray-500">No messages yet.</p>
            <p className="text-xs text-gray-600 mt-1">
              Start the conversation with the customer. They&apos;ll see it as
              a notification on their phone.
            </p>
          </div>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            className={cn(
              'max-w-[80%] px-4 py-2.5 rounded-2xl text-sm',
              m.senderRole === 'admin'
                ? 'ml-auto bg-gold/20 text-gold-light rounded-br-md'
                : 'mr-auto bg-white/5 text-[#F5F2EA] rounded-bl-md',
            )}
          >
            <p className="text-[10px] font-medium text-gray-400 mb-0.5">
              {m.senderName}
            </p>
            <p>{m.text}</p>
            {m.sentAt && (
              <p className="text-[9px] text-gray-500 mt-1">
                {m.sentAt.toDate?.()
                  ? m.sentAt.toDate().toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : ''}
              </p>
            )}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {sendError && (
        <div className="px-4 py-2 text-[11px] text-red-400 bg-red-500/10 border-t border-red-500/20">
          {sendError}
        </div>
      )}
      <form
        onSubmit={sendMessage}
        className="p-4 border-t border-[#2A2A3A] flex gap-2 shrink-0 bg-[#121214]"
      >
        <input
          type="text"
          aria-label="Message to customer"
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message…"
          className="flex-1 bg-[#121214] border border-[#2A2A3A] rounded-xl px-4 py-2.5 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none transition-all focus:border-gold/50"
        />
        <button
          type="submit"
          aria-label={sending ? 'Sending message' : 'Send message'}
          disabled={sending || !text.trim()}
          className="p-3 rounded-xl bg-gold/20 text-gold hover:bg-gold/30 transition-colors shrink-0 disabled:opacity-40"
        >
          <SendHorizonal className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

function BookingRequirementsEditor({booking,onSave}: {booking:BookingRow;onSave:(updates:{serviceRequirements:ServiceRequirements;customLabel:string|null})=>Promise<void>}) {
  const [editing,setEditing]=useState(false);
  const [requirements,setRequirements]=useState<ServiceRequirements>(booking.serviceRequirements ?? {});
  const [name,setName]=useState(booking.customLabel ?? '');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  if (!editing) return <><p className="text-sm text-gray-300">{booking.customLabel || SERVICE_LABELS[booking.serviceType]}</p><p className="text-sm text-gray-400">{requirementsSummary(booking.serviceRequirements)}</p><button type="button" className="mt-2 mr-4 block text-sm text-gold underline" onClick={()=>{setRequirements(booking.serviceRequirements??{});setName(booking.customLabel??'');setError('');setEditing(true);}}>Edit requested services</button></>;
  async function save() {
    if(busy)return;
    if(booking.serviceType==='other'&&!name.trim()){setError('Name the special event.');return;}
    setBusy(true);setError('');
    try{await onSave({serviceRequirements:requirements,customLabel:name.trim()||null});setEditing(false);}catch(err){setError(err instanceof Error?err.message:'Could not save requested services.');}finally{setBusy(false);}
  }
  return <div className="space-y-3">{booking.serviceType==='other'&&<input aria-label="Special event name" className="input-base" value={name} maxLength={120} onChange={event=>setName(event.target.value)}/>}<ShootRequirements type={booking.serviceType} value={requirements} onChange={setRequirements}/>{error&&<p role="alert" className="text-sm text-red-300">{error}</p>}<div className="flex gap-3"><button type="button" disabled={busy} onClick={save} className="btn-gold">{busy?'Saving…':'Save requests'}</button><button type="button" disabled={busy} onClick={()=>setEditing(false)} className="btn-ghost">Cancel</button></div></div>;
}
