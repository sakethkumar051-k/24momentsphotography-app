'use client';

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import {
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  doc,
  updateDoc,
  where,
  onSnapshot,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { callFn } from '@/lib/call-fn';
import { clientDb } from '@/lib/firebase-client';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';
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
  Copy,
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

interface StorageRecord {
  id: string;
  bookingId: string;
  bookingRef: string;
  diskName: string;
  driveNumber: string;
  physicalLocation: string;
  folderPath: string;
  notes: string;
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
    maximumFractionDigits: 0,
  }).format(paise / 100);

// ─── Visual helpers (design-aligned tones, avatars) ──────────
function bookingTone(status: BookingStatus): { bg: string; fg: string } {
  switch (status) {
    case 'in_progress':
      return { bg: 'rgba(201,168,76,0.12)', fg: '#C9A84C' };
    case 'confirmed':
      return { bg: 'rgba(62,157,124,0.12)', fg: '#3E9D7C' };
    case 'completed':
      return { bg: 'rgba(122,168,232,0.12)', fg: '#7AA8E8' };
    case 'delivered':
      return { bg: 'rgba(156,123,196,0.12)', fg: '#9C7BC4' };
    case 'declined':
      return { bg: 'rgba(201,90,79,0.10)', fg: '#C95A4F' };
    case 'pending':
    default:
      return { bg: 'rgba(255,255,255,0.04)', fg: '#8A8A95' };
  }
}

/** Human-friendly status names — raw enums read like machine output. */
function statusLabel(status: BookingStatus): string {
  switch (status) {
    case 'pending':
      return 'New request';
    case 'in_progress':
      return 'In progress';
    case 'declined':
      return 'Declined';
    default:
      return status.replace('_', ' ');
  }
}

function paymentTone(payment: PaymentStatus): { fg: string } {
  switch (payment) {
    case 'paid':
      return { fg: '#3E9D7C' };
    case 'requested':
      return { fg: '#D89D5C' };
    case 'failed':
      return { fg: '#C95A4F' };
    case 'unpaid':
    default:
      return { fg: '#8A8A95' };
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
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// ─── Hooks ──────────────────────────────────────────────────
function useBookings(enabled: boolean) {
  return useQuery({
    queryKey: ['bookings'],
    enabled,
    refetchInterval: 60_000,
    queryFn: async () => {
      const snap = await getDocs(
        query(
          collection(clientDb, 'bookings'),
          orderBy('createdAt', 'desc'),
          limit(500),
        ),
      );
      return snap.docs.map((d) => ({ id: d.id, ...d.data() } as BookingRow));
    },
  });
}

function usePhotographers(enabled = true) {
  return useQuery({
    queryKey: ['photographers-list'],
    enabled,
    queryFn: async () => {
      const snap = await getDocs(
        query(
          collection(clientDb, 'users'),
          where('role', '==', 'photographer'),
          where('isActive', '==', true),
        ),
      );
      return snap.docs.map((d) => ({ uid: d.id, ...d.data() } as Photographer));
    },
  });
}

// ─── Status & Payment Options ───────────────────────────────
const STATUS_OPTIONS: { label: string; value: string }[] = [
  { label: 'All Statuses', value: '' },
  { label: 'New Requests', value: 'pending' },
  { label: 'Confirmed', value: 'confirmed' },
  { label: 'In Progress', value: 'in_progress' },
  { label: 'Completed', value: 'completed' },
  { label: 'Delivered', value: 'delivered' },
  { label: 'Declined', value: 'declined' },
];

const PAYMENT_OPTIONS: { label: string; value: string }[] = [
  { label: 'All Payments', value: '' },
  { label: 'Unpaid', value: 'unpaid' },
  { label: 'Requested', value: 'requested' },
  { label: 'Paid', value: 'paid' },
];

const SERVICE_LABELS: Record<string, string> = {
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
      <button onClick={onClose} className="ml-2 hover:opacity-70">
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
  const firestoreReady = authUid != null;
  const { data: bookings, isLoading, isError, error } = useBookings(firestoreReady);
  const listLoading = authUid === undefined || (firestoreReady && isLoading);
  const searchParams = useSearchParams();
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBooking, setSelectedBooking] = useState<BookingRow | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Auto-open a booking when arriving with ?open=<id> (from dashboard quick links).
  // Consume-once: the 60s refetch re-runs this effect and would otherwise pop
  // the workspace back open every minute after the admin closes it.
  const openedFromLink = useRef<string | null>(null);
  useEffect(() => {
    const openId = searchParams?.get('open');
    if (!openId || !bookings || openedFromLink.current === openId) return;
    const match = bookings.find((b) => b.id === openId);
    if (match) {
      openedFromLink.current = openId;
      setSelectedBooking(match);
    }
  }, [bookings, searchParams]);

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
          onClose={() => setSelectedBooking(null)}
          onToast={(message, type) => setToast({ message, type })}
        />
      </>
    );
  }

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
                  color: active ? '#C9A84C' : '#8A8A95',
                  border: `1px solid ${
                    active ? 'rgba(201,168,76,0.18)' : 'rgba(255,255,255,0.06)'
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
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.06)',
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
              style={{ color: '#55555F' }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, ID, phone, location…"
              className="w-full outline-none"
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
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
          border: '1px solid rgba(255,255,255,0.06)',
          borderRadius: 12,
          overflow: 'hidden',
        }}
      >
        {/* Header row */}
        <div
          className="grid items-center"
          style={{
            gridTemplateColumns: '2.2fr 1.2fr 1fr 1.1fr 1.2fr 1.1fr 60px',
            padding: '10px 22px',
            fontSize: 10,
            color: '#55555F',
            letterSpacing: '0.5px',
            textTransform: 'uppercase',
            fontWeight: 600,
            borderBottom: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div>Customer</div>
          <div>Service · ID</div>
          <div>Event date</div>
          <div>Status</div>
          <div>Photographer</div>
          <div>Payment</div>
          <div></div>
        </div>

        {/* Rows */}
        {listLoading
          ? Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="grid items-center animate-pulse"
                style={{
                  gridTemplateColumns: '2.2fr 1.2fr 1fr 1.1fr 1.2fr 1.1fr 60px',
                  padding: '14px 22px',
                  borderBottom: '1px solid rgba(255,255,255,0.06)',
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
                  className="grid items-center cursor-pointer transition-colors hover:bg-white/[0.02]"
                  style={{
                    gridTemplateColumns: '2.2fr 1.2fr 1fr 1.1fr 1.2fr 1.1fr 60px',
                    padding: '14px 22px',
                    borderBottom:
                      i < filtered.length - 1
                        ? '1px solid rgba(255,255,255,0.06)'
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
                  onClick={() => setSelectedBooking(b)}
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
                      <div className="text-[13px] font-medium truncate" style={{ color: '#F5F2EA' }}>
                        {b.customerName}
                      </div>
                      <div className="text-[10.5px] mt-[2px]" style={{ color: '#8A8A95' }}>
                        {b.customerPhone}
                      </div>
                    </div>
                  </div>

                  {/* Service · ID */}
                  <div>
                    <div className="text-[12px]" style={{ color: '#F5F2EA' }}>
                      {SERVICE_LABELS[b.serviceType] || b.serviceType}
                    </div>
                    <div className="text-[10.5px] font-mono mt-[2px]" style={{ color: '#55555F' }}>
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
                      <div className="text-[10.5px] mt-[2px]" style={{ color: '#8A8A95' }}>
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
                      <span className="italic" style={{ color: '#55555F' }}>Unassigned</span>
                    )}
                  </div>

                  {/* Payment */}
                  <div>
                    <span
                      className="text-[10.5px] font-semibold uppercase tracking-[0.4px]"
                      style={{ color: payTone.fg }}
                    >
                      {b.paymentStatus}
                    </span>
                    {b.price ? (
                      <div
                        className="text-[11px] tabular-nums mt-[2px] font-mono"
                        style={{ color: '#8A8A95' }}
                      >
                        {formatRupees(b.price)}
                      </div>
                    ) : null}
                  </div>

                  <div className="text-right">
                    <ChevronDown
                      style={{ color: '#55555F', transform: 'rotate(-90deg)', width: 14, height: 14, marginLeft: 'auto' }}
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
  const { data: photographers } = usePhotographers();
  type WorkspaceTab =
    | 'overview'
    | 'events'
    | 'crew'
    | 'deliverables'
    | 'payments'
    | 'activity';
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');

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
  const [requestingPayment, setRequestingPayment] = useState(false);
  const [showReassign, setShowReassign] = useState(false);

  // Storage record state
  const [storageRecord, setStorageRecord] = useState<StorageRecord | null>(null);
  const [showStorageForm, setShowStorageForm] = useState(false);
  const [storageForm, setStorageForm] = useState({
    bookingRef: '',
    diskName: '',
    driveNumber: '',
    physicalLocation: '',
    folderPath: '',
    notes: '',
  });

  // Work log state
  const [workLog, setWorkLog] = useState<WorkLog | null>(null);

  // Fetch storage record
  useEffect(() => {
    getDocs(
      query(
        collection(clientDb, 'storageRecords'),
        where('bookingId', '==', booking.id),
      ),
    ).then((snap) => {
      if (!snap.empty) {
        const d = snap.docs[0];
        setStorageRecord({ id: d.id, ...d.data() } as StorageRecord);
      }
    });
  }, [booking.id]);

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
      await updateDoc(doc(clientDb, 'bookings', booking.id), {
        ...data,
        updatedAt: serverTimestamp(),
      });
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

  const handleRequestPayment = useCallback(async () => {
    setRequestingPayment(true);
    try {
      await callFn('createPaymentOrder', { bookingId: booking.id });
      onToast('Payment request sent to customer', 'success');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (error: any) {
      const msg = error?.message || 'Failed to request payment';
      onToast(msg, 'error');
    } finally {
      setRequestingPayment(false);
    }
  }, [booking.id, onToast, queryClient]);

  const handleStatusChange = useCallback(
    (status: BookingStatus) => {
      updateBooking.mutate(
        { status },
        {
          onSuccess: () => onToast(`Status updated to ${status.replace('_', ' ')}`, 'success'),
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

  // Replaces the old dead "client preview" button with the one link admins
  // actually need while a payment is outstanding.
  const handleCopyPayLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/pay/${liveBooking.id}`,
      );
      onToast('Payment link copied — share it with the customer', 'success');
    } catch {
      onToast('Could not copy the payment link', 'error');
    }
  }, [liveBooking.id, onToast]);

  const handleReleasePhotos = useCallback(async () => {
    if (
      !window.confirm(
        'Release photos to the customer?\n\nThey will receive a notification and be able to view/download them.',
      )
    ) {
      return;
    }
    try {
      const deliverySnap = await getDocs(
        query(
          collection(clientDb, 'deliveries'),
          where('bookingId', '==', booking.id),
        ),
      );
      if (!deliverySnap.empty) {
        const deliveryDoc = deliverySnap.docs[0];
        await updateDoc(doc(clientDb, 'deliveries', deliveryDoc.id), {
          released: true,
          releasedAt: serverTimestamp(),
        });
      }
      updateBooking.mutate(
        { deliveryStatus: 'released' },
        {
          onSuccess: () => onToast('Photos released to customer', 'success'),
          onError: () => onToast('Failed to release photos', 'error'),
        },
      );
    } catch {
      onToast('Failed to release photos', 'error');
    }
  }, [booking.id, updateBooking, onToast]);

  const handleSaveStorageRecord = useCallback(async () => {
    if (!adminUid) {
      onToast('Not signed in', 'error');
      return;
    }
    try {
      await addDoc(collection(clientDb, 'storageRecords'), {
        bookingId: booking.id,
        parentType: 'booking',
        parentId: booking.id,
        weddingId: null,
        weddingEventId: null,
        ...storageForm,
        createdByAdminId: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onToast('Storage record saved', 'success');
      setShowStorageForm(false);
      const snap = await getDocs(
        query(
          collection(clientDb, 'storageRecords'),
          where('bookingId', '==', booking.id),
        ),
      );
      if (!snap.empty) {
        const d = snap.docs[0];
        setStorageRecord({ id: d.id, ...d.data() } as StorageRecord);
      }
    } catch {
      onToast('Failed to save storage record', 'error');
    }
  }, [booking.id, storageForm, onToast, adminUid]);

  // Compute hero KPIs
  const eventDate = liveBooking.eventDate?.toDate?.() ?? null;
  const daysToEvent = eventDate
    ? Math.max(0, Math.ceil((eventDate.getTime() - Date.now()) / 86400000))
    : null;
  const totalContract =
    liveBooking.price ?? liveBooking.quotation?.totalAmount ?? 0;
  const advancePaid = liveBooking.advance?.paidAmount ?? 0;
  const paymentPct =
    totalContract > 0 ? Math.round((advancePaid / totalContract) * 100) : 0;
  const progressIdx = liveBooking.progress?.stage
    ? PROGRESS_STAGE_ORDER.indexOf(liveBooking.progress.stage as never)
    : -1;
  const progressTotal = PROGRESS_STAGE_ORDER.length;

  const TABS: { id: WorkspaceTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'events', label: 'Events' },
    { id: 'crew', label: 'Crew' },
    { id: 'deliverables', label: 'Deliverables' },
    { id: 'payments', label: 'Payments' },
    { id: 'activity', label: 'Activity' },
  ];

  return (
    <div
      className="flex flex-col h-full animate-fade-in"
      style={{ background: '#0A0A0B' }}
    >
        {/* Topbar */}
        <div
          className="flex items-center gap-[16px] shrink-0"
          style={{
            height: 56,
            padding: '0 28px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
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
              style={{ color: '#8A8A95' }}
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
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 8,
              color: '#8A8A95',
            }}
          >
            <span className="inline-flex items-center gap-[6px]">
              <Phone className="w-[12px] h-[12px]" /> Call
            </span>
          </a>
          {liveBooking.paymentStatus === 'requested' && (
            <button
              onClick={handleCopyPayLink}
              className="text-[11.5px] font-medium"
              style={{
                padding: '7px 12px',
                background: 'rgba(201,168,76,0.10)',
                border: '1px solid rgba(201,168,76,0.25)',
                borderRadius: 8,
                color: '#C9A84C',
              }}
            >
              <span className="inline-flex items-center gap-[6px]">
                <Copy className="w-[12px] h-[12px]" /> Copy pay link
              </span>
            </button>
          )}
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-white/[0.06]"
            style={{ color: '#8A8A95' }}
            aria-label="Close"
          >
            <X className="w-[16px] h-[16px]" />
          </button>
        </div>

        {/* Hero strip */}
        <div
          className="shrink-0"
          style={{
            padding: '18px 28px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
            background:
              'linear-gradient(180deg, rgba(201,168,76,0.04), transparent)',
          }}
        >
          <div className="flex items-center gap-[20px]">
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
                style={{ color: '#8A8A95' }}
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
                label="Stage"
                value={
                  progressIdx >= 0
                    ? `${progressIdx + 1}/${progressTotal}`
                    : '—'
                }
                color="#C9A84C"
              />
              <HeroKPI
                label="Payment"
                value={`${paymentPct}%`}
                color="#3E9D7C"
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
          className="flex shrink-0"
          style={{
            padding: '0 28px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
            gap: 4,
          }}
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className="text-[12px] font-medium transition-colors"
              style={{
                padding: '12px 14px',
                color: activeTab === t.id ? '#C9A84C' : '#8A8A95',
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
            className="grid"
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
                />
              )}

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
                        className="appearance-none bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 pr-8 text-sm text-white outline-none transition-all focus:border-gold/50"
                      >
                        {STATUS_OPTIONS.filter((o) => o.value).map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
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
                          <span className="text-sm text-white">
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
                              className="appearance-none w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 pr-8 text-sm text-white outline-none transition-all focus:border-gold/50"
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
                    advancePaidPaise={liveBooking.advance?.paidAmount ?? 0}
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
              <Section title="Delivery" icon={<ImagePlus className="w-3.5 h-3.5" />}>
                <div className="space-y-3">
                  <InfoRow
                    label="Status"
                    value={
                      <span className={cn(
                        'badge',
                        liveBooking.deliveryStatus === 'released'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : liveBooking.deliveryStatus === 'uploaded'
                            ? 'bg-blue-500/20 text-blue-400'
                            : 'bg-gray-500/20 text-gray-400',
                      )}>
                        {liveBooking.deliveryStatus || 'pending'}
                      </span>
                    }
                  />

                  {liveBooking.paymentStatus === 'paid' &&
                    liveBooking.deliveryStatus === 'uploaded' && (
                      <button
                        onClick={handleReleasePhotos}
                        disabled={updateBooking.isPending}
                        className="btn-gold py-2.5 px-5 text-sm flex items-center gap-2 w-full justify-center"
                      >
                        <ImagePlus className="w-4 h-4" />
                        Release Photos to Customer
                      </button>
                    )}

                  {liveBooking.deliveryStatus === 'released' && (
                    <div className="flex items-center gap-2 text-emerald-400 text-sm">
                      <CheckCircle2 className="w-4 h-4" />
                      Photos Released ✓
                    </div>
                  )}
                </div>
              </Section>
              )}

              {/* ── DELIVERABLES: Storage Record ── */}
              {activeTab === 'deliverables' && (
              <Section title="Storage Record" icon={<HardDrive className="w-3.5 h-3.5" />}>
                {storageRecord ? (
                  <div className="space-y-2 text-sm">
                    <InfoRow label="Disk" value={storageRecord.diskName} />
                    <InfoRow label="Drive #" value={storageRecord.driveNumber} />
                    <InfoRow label="Location" value={storageRecord.physicalLocation} />
                    <InfoRow label="Path" value={<span className="font-mono text-xs">{storageRecord.folderPath}</span>} />
                    {storageRecord.notes && (
                      <InfoRow label="Notes" value={storageRecord.notes} />
                    )}
                  </div>
                ) : showStorageForm ? (
                  <div className="space-y-3">
                    <input
                      placeholder="Booking Reference"
                      value={storageForm.bookingRef}
                      onChange={(e) => setStorageForm((s) => ({ ...s, bookingRef: e.target.value }))}
                      className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 outline-none focus:border-gold/50"
                    />
                    <input
                      placeholder="Disk Name"
                      value={storageForm.diskName}
                      onChange={(e) => setStorageForm((s) => ({ ...s, diskName: e.target.value }))}
                      className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 outline-none focus:border-gold/50"
                    />
                    <input
                      placeholder="Drive Number"
                      value={storageForm.driveNumber}
                      onChange={(e) => setStorageForm((s) => ({ ...s, driveNumber: e.target.value }))}
                      className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 outline-none focus:border-gold/50"
                    />
                    <input
                      placeholder="Physical Location"
                      value={storageForm.physicalLocation}
                      onChange={(e) => setStorageForm((s) => ({ ...s, physicalLocation: e.target.value }))}
                      className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 outline-none focus:border-gold/50"
                    />
                    <input
                      placeholder="Folder Path"
                      value={storageForm.folderPath}
                      onChange={(e) => setStorageForm((s) => ({ ...s, folderPath: e.target.value }))}
                      className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 outline-none focus:border-gold/50"
                    />
                    <textarea
                      placeholder="Notes"
                      value={storageForm.notes}
                      onChange={(e) => setStorageForm((s) => ({ ...s, notes: e.target.value }))}
                      className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 outline-none focus:border-gold/50 min-h-[60px]"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={handleSaveStorageRecord}
                        className="btn-gold py-2 px-4 text-sm flex-1"
                      >
                        Save Record
                      </button>
                      <button
                        onClick={() => setShowStorageForm(false)}
                        className="btn-ghost py-2 px-4 text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowStorageForm(true)}
                    className="btn-outline py-2 px-4 text-sm flex items-center gap-2"
                  >
                    <HardDrive className="w-4 h-4" />
                    Add Storage Record
                  </button>
                )}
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
                    adminEmail={null}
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
}: {
  booking: BookingRow;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onNavigate: (tab: 'events' | 'crew' | 'deliverables' | 'payments') => void;
}) {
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
          style={{ color: '#8A8A95', lineHeight: 1.55 }}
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
              color: '#C95A4F',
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
          <X className="w-[14px] h-[14px]" style={{ color: '#C95A4F' }} />
          <span className="font-semibold" style={{ fontSize: 13, color: '#C95A4F' }}>
            This request was declined
          </span>
        </div>
        {booking.declineReason && (
          <p className="text-[11.5px] mt-[6px]" style={{ color: '#8A8A95' }}>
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
      text = `Quotation sent — waiting for ${name} to review it.`;
      waiting = true;
    } else if (qStatus === 'rejected') {
      text = `${name} declined the quotation. Revise it and resend.`;
      actionLabel = 'Revise quotation';
      actionTab = 'payments';
    } else if (advStatus === 'not_requested') {
      text = 'Quotation accepted. Request the advance payment to lock the date in.';
      actionLabel = 'Request advance';
      actionTab = 'payments';
    } else if (advStatus === 'requested') {
      text = `Advance requested — waiting for ${name} to pay.`;
      waiting = true;
    } else if (!booking.assignedPhotographerId) {
      text = 'Advance received. Assign a photographer to own this event.';
      actionLabel = 'Assign crew';
      actionTab = 'crew';
    } else {
      text = 'All set — live tracking starts automatically on event day.';
      actionLabel = 'Open tracking';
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
  } else if (booking.status === 'delivered') {
    if (booking.paymentStatus === 'paid') {
      text = 'Fully delivered and paid — nothing left to do.';
      waiting = false;
    } else {
      text = 'Delivered. Collect the remaining balance when possible.';
      waiting = true;
    }
  }

  return (
    <div
      className="flex items-center justify-between gap-3 flex-wrap"
      style={{
        background: '#121214',
        border: '1px solid rgba(255,255,255,0.06)',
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
        <span className="text-[12.5px] truncate" style={{ color: '#F5F2EA' }}>
          {text}
        </span>
      </div>
      {actionLabel && (
        <button
          onClick={() => onNavigate(actionTab)}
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
  const total =
    booking.price ?? booking.quotation?.totalAmount ?? 0;
  const advance = booking.advance?.paidAmount ?? 0;
  const outstanding = Math.max(0, total - advance);

  return (
    <div className="space-y-[14px]" style={{ position: 'sticky', top: 22 }}>
      {/* OVERVIEW · couple + payments + service quick view */}
      {activeTab === 'overview' && (
        <>
          <SidePanel title="Couple">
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
                  style={{ color: '#8A8A95' }}
                >
                  <Phone className="w-[10px] h-[10px]" />
                  {booking.customerPhone}
                </a>
              </div>
            </div>
          </SidePanel>

          <SidePanel title="Payments" right={total ? formatRupees(advance) + ' / ' + formatRupees(total) : '—'}>
            <div className="h-[5px] rounded mt-[2px] mb-[12px] overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
              <div
                className="h-full"
                style={{
                  width: total > 0 ? `${Math.min(100, (advance / total) * 100)}%` : '0%',
                  background: '#C9A84C',
                }}
              />
            </div>
            <SideRow label={booking.paymentStatus.toUpperCase()} value={total ? formatRupees(total) : 'No quote'} valueTone="#C9A84C" />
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
                style={{ color: '#55555F' }}
              >
                Payouts default to 35% of contract. Override via crew assignments.
              </p>
            </>
          ) : (
            <p className="text-[11.5px] italic" style={{ color: '#8A8A95' }}>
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
          <SidePanel title="Quick actions">
            <div className="flex flex-col gap-[6px]">
              {[
                'Send payment reminder',
                'Generate invoice',
                'Record manual payment',
                'Edit milestone schedule',
                'Download receipts (PDF)',
              ].map((label) => (
                <button
                  key={label}
                  type="button"
                  className="flex items-center justify-between text-left"
                  style={{
                    padding: '10px 12px',
                    background: 'rgba(255,255,255,0.02)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    borderRadius: 8,
                    fontSize: 11.5,
                    color: '#F5F2EA',
                    fontWeight: 500,
                  }}
                >
                  {label}
                  <ChevronDown
                    style={{
                      color: '#55555F',
                      transform: 'rotate(-90deg)',
                      width: 12,
                      height: 12,
                    }}
                  />
                </button>
              ))}
            </div>
          </SidePanel>

          <SidePanel title="Status flags">
            <SideRow
              label="Quotation"
              value={(booking.quotation?.status ?? 'draft').toUpperCase()}
              valueTone="#C9A84C"
            />
            <SideRow
              label="Advance"
              value={(booking.advance?.status ?? 'not_requested').replace(/_/g, ' ').toUpperCase()}
              valueTone={booking.advance?.status === 'paid' ? '#3E9D7C' : '#C9A84C'}
            />
            <SideRow
              label="Final payment"
              value={booking.paymentStatus.toUpperCase()}
              valueTone={booking.paymentStatus === 'paid' ? '#3E9D7C' : '#C9A84C'}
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
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div
        className="flex items-center justify-between"
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <span className="font-semibold" style={{ fontSize: 13, color: '#F5F2EA' }}>
          {title}
        </span>
        {right && <span style={{ fontSize: 11, color: '#8A8A95' }}>{right}</span>}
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
      <span className="text-[11.5px]" style={{ color: '#8A8A95' }}>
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
    <SidePanel title="Couple feedback" right={`${recent.length} messages`}>
      {recent.length === 0 ? (
        <p className="text-[11.5px] italic" style={{ color: '#8A8A95' }}>
          No customer messages yet.
        </p>
      ) : (
        recent.map((m, i) => (
          <div
            key={i}
            className="flex items-start gap-[10px]"
            style={{
              padding: '12px 0',
              borderTop: i > 0 ? '1px solid rgba(255,255,255,0.06)' : 'none',
            }}
          >
            <div
              className="flex items-center justify-center font-bold shrink-0"
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                background: '#9C7BC4',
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
                <span className="text-[10px]" style={{ color: '#55555F' }}>
                  {m.ago}
                </span>
              </div>
              <div
                className="text-[11.5px] mt-[4px] leading-[1.5]"
                style={{ color: '#8A8A95' }}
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
function ActivitySidebarPanels({ booking }: { booking: BookingRow }) {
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
      <SidePanel title="Filter">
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
                style={{ color: '#8A8A95' }}
              >
                {p.v}
              </span>
            </div>
          ))}
        </div>
      </SidePanel>

      <SidePanel title="Export">
        <div className="flex flex-col gap-[6px]">
          {['Audit log (CSV)', 'Email summary to studio', 'Share read-only link'].map(
            (label) => (
              <button
                key={label}
                type="button"
                className="flex items-center justify-between text-left"
                style={{
                  padding: '10px 12px',
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  borderRadius: 8,
                  fontSize: 11.5,
                  color: '#F5F2EA',
                  fontWeight: 500,
                }}
              >
                {label}
                <ChevronDown
                  style={{
                    color: '#55555F',
                    transform: 'rotate(-90deg)',
                    width: 12,
                    height: 12,
                  }}
                />
              </button>
            ),
          )}
        </div>
      </SidePanel>
    </>
  );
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
  const total =
    booking.price ?? booking.quotation?.totalAmount ?? 0;
  const advancePaid =
    booking.advance?.status === 'paid'
      ? booking.advance.paidAmount ?? 0
      : 0;
  const balance = Math.max(0, total - advancePaid);
  const discount = (booking.quotation as Record<string, unknown> | undefined)?.discount as
    | { amountPaise: number; reason: string; appliedAt?: unknown }
    | undefined;

  // ── Apply discount form state
  const [discountInput, setDiscountInput] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [applyingDiscount, setApplyingDiscount] = useState(false);
  const [showDiscountForm, setShowDiscountForm] = useState(false);

  // ── Request / Edit balance state
  const [editPriceInput, setEditPriceInput] = useState('');
  const [busy, setBusy] = useState<
    null | 'request' | 'edit' | 'cancel'
  >(null);

  async function handleRequest() {
    if (!total || total <= 0) {
      onToast('Set a quotation total first', 'error');
      return;
    }
    setBusy('request');
    try {
      await callFn('createPaymentOrder', { bookingId: booking.id });
      onToast('Payment request sent to customer', 'success');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setBusy(null);
    }
  }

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
        `Discount applied — new total ₹${(out.newTotal / 100).toLocaleString('en-IN')}`,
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

  async function handleEditRequest() {
    const rupees = parseFloat(editPriceInput);
    if (isNaN(rupees) || rupees <= 0) {
      onToast('Enter a valid amount', 'error');
      return;
    }
    setBusy('edit');
    try {
      await callFn('editBookingPaymentRequest', {
        bookingId: booking.id,
        newPricePaise: Math.round(rupees * 100),
      });
      onToast('Updated payment request sent to customer', 'success');
      setEditPriceInput('');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setBusy(null);
    }
  }

  async function handleCancelRequest() {
    if (
      !window.confirm(
        'Cancel this pending payment request? The customer will no longer be able to pay it; you can issue a new one.',
      )
    ) {
      return;
    }
    setBusy('cancel');
    try {
      await callFn('cancelBookingPaymentRequest', {
        bookingId: booking.id,
        reason: 'Cancelled by admin',
      });
      onToast('Payment request cancelled', 'success');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setBusy(null);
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
          className="grid"
          style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}
        >
          <KvBlock
            label="Quotation total"
            value={total ? formatRupees(total) : 'No quote'}
            color="#F5F2EA"
          />
          <KvBlock
            label="Advance paid"
            value={formatRupees(advancePaid)}
            color="#3E9D7C"
          />
          <KvBlock
            label="Balance due"
            value={formatRupees(balance)}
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
              style={{ color: '#8A8A95' }}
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
                  style={{ color: '#8A8A95' }}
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
                      className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg pl-9 pr-4 py-2.5 text-sm text-white outline-none focus:border-gold/50"
                    />
                  </div>
                </div>
                <input
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  placeholder="Reason (e.g. loyal customer, off-season)"
                  className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-4 py-2.5 text-sm text-white outline-none focus:border-gold/50"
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
            {booking.paymentStatus}
          </span>
        </div>

        {/* unpaid / failed → request balance */}
        {(booking.paymentStatus === 'unpaid' ||
          booking.paymentStatus === 'failed') &&
          balance > 0 && (
          <button
            onClick={handleRequest}
            disabled={busy !== null}
            className="btn-gold py-2.5 px-5 text-sm flex items-center gap-2 w-full justify-center disabled:opacity-50"
          >
            {busy === 'request' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Creating payment order…
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                Request {formatRupees(balance)} balance
              </>
            )}
          </button>
        )}

        {/* requested → edit + cancel */}
        {booking.paymentStatus === 'requested' && (
          <div
            className="space-y-3"
            style={{
              padding: '14px',
              background: 'rgba(217,141,76,0.06)',
              border: '1px solid rgba(217,141,76,0.20)',
              borderRadius: 8,
            }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium" style={{ color: '#D89D5C' }}>
                Awaiting customer payment · {formatRupees(balance)}
              </span>
              <button
                onClick={handleCancelRequest}
                disabled={busy !== null}
                className="text-[11px] font-medium disabled:opacity-50"
                style={{
                  padding: '5px 10px',
                  background: 'transparent',
                  border: '1px solid rgba(201,90,79,0.30)',
                  borderRadius: 6,
                  color: '#C95A4F',
                }}
              >
                {busy === 'cancel' ? 'Cancelling…' : 'Cancel request'}
              </button>
            </div>

            <div>
              <label
                className="text-[10px] uppercase tracking-[0.5px] font-semibold block mb-1"
                style={{ color: '#8A8A95' }}
              >
                Edit & re-issue with new total
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <IndianRupee className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                  <input
                    type="number"
                    value={editPriceInput}
                    onChange={(e) => setEditPriceInput(e.target.value)}
                    placeholder="New full price (₹)"
                    className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg pl-9 pr-4 py-2 text-sm text-white outline-none focus:border-gold/50"
                  />
                </div>
                <button
                  onClick={handleEditRequest}
                  disabled={busy !== null || !editPriceInput}
                  className="btn-gold py-2 px-4 text-sm whitespace-nowrap disabled:opacity-50"
                >
                  {busy === 'edit' ? 'Updating…' : 'Update'}
                </button>
              </div>
              <p
                className="text-[10.5px] mt-1"
                style={{ color: '#8A8A95' }}
              >
                Cancels the current order and sends a fresh request.
              </p>
            </div>
          </div>
        )}

        {/* paid → confirmation */}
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
            <CheckCircle2 className="w-4 h-4" style={{ color: '#3E9D7C' }} />
            <span style={{ color: '#3E9D7C' }}>
              Paid · {formatRupees(total)}
            </span>
          </div>
        )}
      </div>
    </Section>
  );
}

// ─── Deliverables · top stat row + production pipeline ────
function DeliverablesStatsRow({ booking }: { booking: BookingRow }) {
  // Compute KPIs from existing fields
  const albumStage = booking.album?.stage ?? 'not_started';
  const diskStage = booking.diskDelivery?.stage ?? 'not_started';
  const deliveryStatus = booking.deliveryStatus ?? 'pending';
  const items = [
    { name: 'Photos', stage: deliveryStatus, progress: deliveryStatus === 'released' ? 100 : deliveryStatus === 'uploaded' ? 60 : 0 },
    { name: 'Album', stage: albumStage, progress: albumStage === 'delivered' ? 100 : albumStage === 'shipped' ? 80 : albumStage === 'printing' ? 60 : albumStage === 'design_in_progress' ? 40 : albumStage === 'photos_selected' ? 20 : 0 },
    { name: 'Disk delivery', stage: diskStage, progress: diskStage === 'delivered' ? 100 : diskStage === 'shipped' ? 75 : diskStage === 'printing' ? 50 : 25 },
  ];
  const delivered = items.filter((i) => i.progress === 100).length;
  const inProgress = items.filter((i) => i.progress > 0 && i.progress < 100).length;
  const avgProgress = Math.round(items.reduce((s, i) => s + i.progress, 0) / items.length);

  return (
    <div
      className="grid"
      style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 14 }}
    >
      <DStat label="Items" value={items.length} sub={`${delivered} delivered · ${inProgress} in progress`} />
      <DStat label="Avg progress" value={`${avgProgress}%`} sub="across all items" />
      <DStat
        label="Photos status"
        value={deliveryStatus.toUpperCase()}
        sub={booking.paymentStatus === 'paid' ? 'Payment cleared' : 'Awaiting payment'}
        valueColor={deliveryStatus === 'released' ? '#3E9D7C' : '#C9A84C'}
      />
      <DStat
        label="Album stage"
        value={String(albumStage).replace(/_/g, ' ')}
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
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: 12,
        padding: '18px',
      }}
    >
      <div
        className="font-semibold uppercase tracking-[0.5px]"
        style={{ fontSize: 10.5, color: '#8A8A95' }}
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
        <div className="text-[10.5px] mt-[4px]" style={{ color: '#8A8A95' }}>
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
      source: 'Premium leather bind',
      stage: String(booking.album?.stage ?? 'not_started').replace(/_/g, ' '),
      tone: booking.album?.stage === 'delivered' ? 'green' : booking.album?.stage ? 'gold' : 'mute',
      progress:
        booking.album?.stage === 'delivered'
          ? 100
          : booking.album?.stage === 'shipped'
            ? 80
            : booking.album?.stage === 'printing'
              ? 60
              : booking.album?.stage === 'design_in_progress'
                ? 40
                : booking.album?.stage === 'photos_selected'
                  ? 20
                  : 0,
      eta: booking.album?.trackingNumber ? `Tracking ${booking.album.trackingNumber}` : '—',
    },
    {
      item: 'Disk delivery',
      source: 'Physical hard disk',
      stage: String(booking.diskDelivery?.stage ?? 'not_started').replace(/_/g, ' '),
      tone:
        booking.diskDelivery?.stage === 'delivered'
          ? 'green'
          : booking.diskDelivery?.stage
            ? 'blue'
            : 'mute',
      progress:
        booking.diskDelivery?.stage === 'delivered'
          ? 100
          : booking.diskDelivery?.stage === 'shipped'
            ? 75
            : booking.diskDelivery?.stage
              ? 50
              : 0,
      eta: booking.diskDelivery?.trackingNumber
        ? `Tracking ${booking.diskDelivery.trackingNumber}`
        : '—',
    },
  ];
  const tones: Record<Row['tone'], { bg: string; fg: string }> = {
    gold: { bg: 'rgba(201,168,76,0.12)', fg: '#C9A84C' },
    green: { bg: 'rgba(62,157,124,0.12)', fg: '#3E9D7C' },
    blue: { bg: 'rgba(122,168,232,0.12)', fg: '#7AA8E8' },
    mute: { bg: 'rgba(255,255,255,0.05)', fg: '#8A8A95' },
  };
  return (
    <div
      style={{
        background: '#121214',
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div
        className="flex items-center justify-between"
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <div className="font-semibold" style={{ fontSize: 13, color: '#F5F2EA' }}>
          Production pipeline
        </div>
        <span style={{ fontSize: 11, color: '#8A8A95' }}>
          {rows.filter((r) => r.progress === 100).length} of {rows.length} delivered
        </span>
      </div>
      <div
        className="grid items-center"
        style={{
          gridTemplateColumns: '2fr 1.4fr 1fr 1.6fr 100px',
          padding: '10px 18px',
          fontSize: 10,
          color: '#55555F',
          letterSpacing: '0.5px',
          textTransform: 'uppercase',
          fontWeight: 600,
          borderBottom: '1px solid rgba(255,255,255,0.06)',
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
          className="grid items-center"
          style={{
            gridTemplateColumns: '2fr 1.4fr 1fr 1.6fr 100px',
            padding: '14px 18px',
            borderBottom: i < rows.length - 1 ? '1px solid rgba(255,255,255,0.06)' : 'none',
          }}
        >
          <div className="text-[12.5px] font-medium" style={{ color: '#F5F2EA' }}>
            {r.item}
          </div>
          <div className="text-[11px]" style={{ color: '#8A8A95' }}>
            {r.source}
          </div>
          <div>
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
          <div className="flex items-center gap-[10px]">
            <div
              className="flex-1 h-[5px] rounded overflow-hidden"
              style={{ background: 'rgba(255,255,255,0.06)' }}
            >
              <div
                className="h-full rounded"
                style={{
                  width: `${r.progress}%`,
                  background: r.progress === 100 ? '#3E9D7C' : '#C9A84C',
                }}
              />
            </div>
            <span
              className="text-[10.5px] tabular-nums"
              style={{ color: '#8A8A95', minWidth: 30, textAlign: 'right' }}
            >
              {r.progress}%
            </span>
          </div>
          <div className="text-[11px]" style={{ color: '#8A8A95' }}>
            {r.eta}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Payments · big 3-number summary row ──────────────
function PaymentsSummaryRow({ booking }: { booking: BookingRow }) {
  const total = booking.price ?? booking.quotation?.totalAmount ?? 0;
  const advance = booking.advance?.paidAmount ?? 0;
  const outstanding = Math.max(0, total - advance);
  const eventDate = booking.eventDate?.toDate?.();
  const daysToEvent = eventDate
    ? Math.ceil((eventDate.getTime() - Date.now()) / 86400000)
    : null;
  const dueLabel =
    outstanding === 0
      ? 'All paid'
      : daysToEvent != null && daysToEvent < 0
        ? `Overdue · ${Math.abs(daysToEvent)} days`
        : daysToEvent != null
          ? `Due in ${daysToEvent} days`
          : 'Due TBD';
  return (
    <div
      style={{
        background: '#121214',
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div
        className="grid"
        style={{
          padding: '20px 24px',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 24,
        }}
      >
        <div>
          <div
            className="font-semibold uppercase tracking-[0.5px]"
            style={{ fontSize: 10.5, color: '#8A8A95' }}
          >
            Contract value
          </div>
          <div
            className="font-display font-semibold tracking-[-0.5px] tabular-nums"
            style={{ fontSize: 30, marginTop: 8, color: '#F5F2EA' }}
          >
            {total ? formatRupees(total) : 'No quote'}
          </div>
        </div>
        <div>
          <div
            className="font-semibold uppercase tracking-[0.5px]"
            style={{ fontSize: 10.5, color: '#8A8A95' }}
          >
            Received
          </div>
          <div
            className="font-display font-semibold tracking-[-0.5px] tabular-nums"
            style={{ fontSize: 30, marginTop: 8, color: '#3E9D7C' }}
          >
            {formatRupees(advance)}
          </div>
          <div className="text-[11px] mt-[4px]" style={{ color: '#8A8A95' }}>
            {total > 0
              ? `${Math.round((advance / total) * 100)}% of contract`
              : '—'}
          </div>
        </div>
        <div>
          <div
            className="font-semibold uppercase tracking-[0.5px]"
            style={{ fontSize: 10.5, color: '#8A8A95' }}
          >
            Outstanding
          </div>
          <div
            className="font-display font-semibold tracking-[-0.5px] tabular-nums"
            style={{ fontSize: 30, marginTop: 8, color: '#C9A84C' }}
          >
            {formatRupees(outstanding)}
          </div>
          <div className="text-[11px] mt-[4px]" style={{ color: '#C9A84C' }}>
            {dueLabel}
          </div>
        </div>
      </div>
      <div style={{ padding: '0 24px 20px' }}>
        <div
          className="h-[8px] rounded overflow-hidden flex"
          style={{ background: 'rgba(255,255,255,0.06)' }}
        >
          <div
            style={{
              height: '100%',
              width: total > 0 ? `${Math.min(100, (advance / total) * 100)}%` : '0%',
              background: '#3E9D7C',
            }}
          />
          <div
            style={{
              height: '100%',
              width:
                total > 0
                  ? `${Math.max(0, 100 - Math.min(100, (advance / total) * 100))}%`
                  : '0%',
              background: 'rgba(201,168,76,0.6)',
            }}
          />
        </div>
        <div
          className="flex justify-between mt-[8px] text-[10px]"
          style={{ color: '#8A8A95' }}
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
      who: 'Customer',
      what: 'accepted quotation',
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
      who: 'Customer',
      what: 'paid advance',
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
      who: 'Crew',
      what: 'updated stage',
      sub: String(h.stage).replace(/_/g, ' '),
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
      sub: String(h.stage).replace(/_/g, ' '),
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
      sub: String(h.stage).replace(/_/g, ' '),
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

  const dotColor = { gold: '#C9A84C', green: '#3E9D7C', mute: 'rgba(255,255,255,0.12)', red: '#C95A4F' };
  return (
    <Section title="Audit timeline" icon={<ClipboardList className="w-3.5 h-3.5" />}>
      {groups.length === 0 ? (
        <p className="text-sm text-gray-500 italic">No activity yet.</p>
      ) : (
        groups.map((g, gi) => (
          <div key={gi} style={{ marginBottom: gi < groups.length - 1 ? 22 : 0 }}>
            <div
              className="font-semibold uppercase tracking-[0.5px]"
              style={{ fontSize: 10.5, color: '#55555F', marginBottom: 10 }}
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
                  background: 'rgba(255,255,255,0.06)',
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
                      <span style={{ color: '#8A8A95' }}> {a.what}</span>
                    </div>
                    {a.sub && (
                      <div
                        className="text-[10.5px] mt-[3px]"
                        style={{ color: '#55555F' }}
                      >
                        {a.sub}
                      </div>
                    )}
                  </div>
                  <div
                    className="font-mono tabular-nums text-right"
                    style={{ fontSize: 10, color: '#55555F' }}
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
                    placeholder="Description (e.g. Coverage, Album)"
                    value={l.label}
                    onChange={(e) => updateLine(idx, { label: e.target.value })}
                    className="flex-1 bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 outline-none focus:border-gold/50"
                  />
                  <div className="relative w-28 shrink-0">
                    <IndianRupee className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-500" />
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={l.rupees}
                      onChange={(e) => updateLine(idx, { rupees: e.target.value })}
                      className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg pl-7 pr-2 py-2 text-sm text-white placeholder:text-gray-500 outline-none focus:border-gold/50 tabular-nums"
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
            </button>

            <textarea
              placeholder="Notes for the customer (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-white placeholder:text-gray-500 outline-none focus:border-gold/50 min-h-[60px]"
            />

            <div className="flex items-center justify-between pt-2 border-t border-[#2A2A3A]/60">
              <span className="text-sm text-gray-400">Total</span>
              <span className="text-base font-semibold text-gold tabular-nums">
                {formatRupees(totalPaise)}
              </span>
            </div>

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

  const [percentage, setPercentage] = useState<number>(advance?.percentage ?? 20);
  const [requesting, setRequesting] = useState(false);

  const computedAmount = useMemo(() => {
    const total = quotation?.totalAmount ?? 0;
    return Math.round((total * percentage) / 100);
  }, [percentage, quotation?.totalAmount]);

  const handleRequest = async () => {
    if (!quotationAccepted || percentage < 1 || percentage > 100) return;
    setRequesting(true);
    try {
      await callFn('setBookingAdvance', { bookingId: booking.id, percentage });
      onToast(`Advance request sent (${percentage}%)`, 'success');
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
    } catch (err: unknown) {
      const e = err as { message?: string };
      onToast(e?.message || 'Failed to request advance', 'error');
    } finally {
      setRequesting(false);
    }
  };

  if (!quotationAccepted) {
    return (
      <Section title="Advance Payment" icon={<Wallet className="w-3.5 h-3.5" />}>
        <p className="text-sm text-gray-500 italic flex items-center gap-2">
          <Lock className="w-3.5 h-3.5" />
          Customer must accept the quotation before requesting an advance.
        </p>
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
              value={formatDateTime(advance.paidAt)}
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
            <span>Awaiting customer payment</span>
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
                onClick={() => setPercentage(p)}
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
              if (!isNaN(v)) setPercentage(Math.min(100, Math.max(1, v)));
            }}
            className="w-20 bg-[#12121A] border border-[#2A2A3A] rounded-lg px-2 py-1.5 text-xs text-white outline-none focus:border-gold/50 text-center"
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
              Creating order…
            </>
          ) : (
            <>
              <Send className="w-4 h-4" />
              Request Advance ({percentage}%)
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
    <div className="bg-[#12121A]/60 rounded-xl p-4 border border-[#2A2A3A]/60">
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
      <span className={cn('text-sm text-white', cap && 'capitalize')}>
        {value || '—'}
      </span>
    </div>
  );
}

// ─── Overview: Live event hero (top of Overview tab) ──────
function OverviewLiveCard({ booking }: { booking: BookingRow }) {
  const isLive = booking.status === 'in_progress';
  const status = booking.status?.replace('_', ' ');
  const eventDate = booking.eventDate?.toDate?.();
  const start = eventDate
    ? eventDate.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';
  const cardBg = isLive ? 'rgba(62,157,124,0.06)' : 'rgba(255,255,255,0.025)';
  const borderColor = isLive ? 'rgba(62,157,124,0.25)' : 'rgba(255,255,255,0.06)';
  const stageLabel = booking.progress?.stage
    ? String(booking.progress.stage).replace(/_/g, ' ')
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
        className="flex items-center justify-between"
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <div className="flex items-center gap-[8px]">
          <span
            className="rounded-full"
            style={{
              width: 6,
              height: 6,
              background: isLive ? '#3E9D7C' : '#8A8A95',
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
        <span style={{ fontSize: 11, color: '#8A8A95' }}>
          {eventDate
            ? `${start} · ${booking.eventLocation || '—'}`
            : booking.eventLocation || '—'}
        </span>
      </div>
      <div
        className="grid"
        style={{
          padding: '16px 18px',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 14,
        }}
      >
        <KvBlock
          label="Crew"
          value={booking.assignedPhotographerName ? '1 / 1' : '0 / 1'}
          color={booking.assignedPhotographerName ? '#3E9D7C' : '#D89D5C'}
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
          value={booking.paymentStatus.toUpperCase()}
          color={
            booking.paymentStatus === 'paid'
              ? '#3E9D7C'
              : booking.paymentStatus === 'requested'
                ? '#D89D5C'
                : '#8A8A95'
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
        style={{ fontSize: 10.5, color: '#8A8A95' }}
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
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: 12,
        overflow: 'hidden',
      }}
    >
      <div
        className="flex items-center justify-between"
        style={{
          padding: '14px 18px',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <div className="font-semibold" style={{ fontSize: 13, color: '#F5F2EA' }}>
          Event timeline
        </div>
        <span style={{ fontSize: 11, color: '#8A8A95' }}>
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
                borderTop: i > 0 ? '1px solid rgba(255,255,255,0.06)' : 'none',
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
                    ? '2px solid #3E9D7C'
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
                      background: '#3E9D7C',
                    }}
                  />
                )}
              </div>
              <div
                className="text-[12px]"
                style={{
                  color: live ? '#F5F2EA' : i > idx ? '#8A8A95' : '#F5F2EA',
                  fontWeight: live ? 600 : 500,
                }}
              >
                {stage.replace(/_/g, ' ')}
              </div>
              <div>
                {done && (
                  <span
                    className="text-[10.5px] font-medium"
                    style={{ color: '#3E9D7C' }}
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
        style={{ fontSize: 9.5, color: '#8A8A95' }}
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
  adminEmail,
}: {
  bookingId: string;
  adminUid: string | null | undefined;
  adminEmail: string | null;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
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
    });
    return () => unsub();
  }, [bookingId]);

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
      await addDoc(collection(clientDb, 'bookings', bookingId, 'messages'), {
        senderId: adminUid,
        senderRole: 'admin',
        senderName: adminEmail || 'Admin',
        text: msg,
        readByAdmin: true,
        readByPhotographer: false,
        sentAt: serverTimestamp(),
      });
      // Only clear input on success so users never silently lose typed text.
      setText('');
    } catch {
      setSendError('Could not send — please try again');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && (
          <div className="text-center mt-12">
            <MessageSquare className="w-10 h-10 text-gray-600 mx-auto mb-3" />
            <p className="text-sm text-gray-500">No messages yet.</p>
            <p className="text-xs text-gray-600 mt-1">
              Start the conversation with the photographer.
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
                : 'mr-auto bg-white/5 text-white rounded-bl-md',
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
        className="p-4 border-t border-[#2A2A3A] flex gap-2 shrink-0 bg-[#0D0D14]"
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message…"
          className="flex-1 bg-[#12121A] border border-[#2A2A3A] rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-gray-500 outline-none transition-all focus:border-gold/50"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          className="p-3 rounded-xl bg-gold/20 text-gold hover:bg-gold/30 transition-colors shrink-0 disabled:opacity-40"
        >
          <SendHorizonal className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
