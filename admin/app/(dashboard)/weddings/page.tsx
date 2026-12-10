'use client';

import { useDialog } from '@/hooks/useDialog';
import ShootRequirements from '@/components/ShootRequirements';
import QuotePreview from '@/components/QuotePreview';
import { EVENT_LABELS as CATALOGUE_EVENTS, requirementsSummary, type ServiceRequirements, type CoverageSide } from '@/lib/shoot-catalogue';

import './wedding-events.css';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { callFn } from '@/lib/call-fn';
import { humanize } from '@/lib/labels';
import { clientDb } from '@/lib/firebase-client';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';
import { calendarDaysUntil } from '@/lib/calendar-days';
import { reviveTimestamps } from '@/lib/revive-timestamps';
import { adminGet } from '@/lib/admin-fetch';
import { weddingWorkflow } from '@/lib/wedding-workflow';
import { coverageHours } from '@/lib/wedding-event-metrics';
import type {
  WeddingDocument,
  WeddingEventDocument,
  WeddingStatus,
  InstallmentDocument,
} from '@/types';
import { StageStepper } from '@/components/StageStepper';
import { WorkAssignmentsPanel } from '@/components/WorkAssignmentsPanel';
import { StorageRecordPanel } from '@/components/StorageRecordPanel';
import { WeddingGearPanel } from '@/components/WeddingGearPanel';
import { LifecycleStepper } from '@/components/LifecycleStepper';
import { EventDeliveryPanel } from '@/components/EventDeliveryPanel';
import EventCrewChat from '@/components/EventCrewChat';
import RecordPaymentDialog from '@/components/RecordPaymentDialog';
import RecordCashButton from '@/components/RecordCashButton';
import DeleteRecordButton from '@/components/DeleteRecordButton';
import { weddingPaymentSummary } from '@/lib/payment-math';
import {
  Heart,
  Search,
  ChevronDown,
  X,
  Calendar,
  User,
  MapPin,
  Loader2,
  Send,
  IndianRupee,
  CheckCircle2,
  AlertCircle,
  Plus,
  Users as UsersIcon,
  MessageSquare,
  SendHorizonal,
  Pencil,
  Trash2,
} from 'lucide-react';
// `eventLocation` is read on weddings; ensure type covers it (already in WeddingDocument).
import { cn, shortId, formatDate, formatDateTime } from '@/lib/utils';
import AdminTopbar from '@/components/ui/AdminTopbar';

const WEDDING_STATUS_LABELS: Record<WeddingStatus, string> = {
  inquiry: 'New enquiry',
  quotation_sent: 'Quote sent',
  quotation_accepted: 'Quote accepted',
  advance_pending: 'Advance due',
  active: 'Confirmed',
  completed: 'Shot · delivery pending',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const WEDDING_STATUS_COLORS: Record<WeddingStatus, string> = {
  inquiry: 'bg-amber-500/20 text-amber-400',
  quotation_sent: 'bg-gold/20 text-gold',
  quotation_accepted: 'bg-blue-500/20 text-blue-400',
  advance_pending: 'bg-gold/20 text-gold',
  active: 'bg-emerald-500/20 text-emerald-400',
  completed: 'bg-indigo-500/20 text-indigo-400',
  delivered: 'bg-purple-500/20 text-purple-400',
  cancelled: 'bg-gray-500/20 text-gray-400',
};

// Design-aligned stage tone: muted, premium dot+pill colors
function weddingStageTone(s: WeddingStatus): { bg: string; fg: string } {
  switch (s) {
    case 'active':
      return { bg: 'rgba(201,168,76,0.12)', fg: '#C9A84C' };
    case 'quotation_accepted':
      return { bg: 'rgba(122,168,232,0.12)', fg: '#8DB7EE' };
    case 'completed':
    case 'delivered':
      return { bg: 'rgba(62,157,124,0.12)', fg: '#65B998' };
    case 'quotation_sent':
    case 'advance_pending':
      return { bg: 'rgba(217,141,76,0.12)', fg: '#D89D5C' };
    case 'inquiry':
    default:
      return { bg: 'rgba(255,255,255,0.05)', fg: '#A1A1AC' };
  }
}

// Stable seeded gradient for couple avatar tiles
const WEDDING_AVATAR_GRADIENTS: [string, string][] = [
  ['#3a2e1f', '#5a4628'],
  ['#28342f', '#3a4f47'],
  ['#3a2122', '#5a3438'],
  ['#1f2a3a', '#324558'],
  ['#3a3422', '#5a5232'],
  ['#22322f', '#324742'],
  ['#3a2638', '#5a3a58'],
];
function weddingAvatarGradient(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  const [a, b] =
    WEDDING_AVATAR_GRADIENTS[Math.abs(hash) % WEDDING_AVATAR_GRADIENTS.length];
  return `linear-gradient(135deg, ${a}, ${b})`;
}

const EVENT_LABELS: Record<string,string> = CATALOGUE_EVENTS;

function formatRupees(paise: number | null | undefined): string {
  if (paise == null) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    // Show paise as two digits (₹42,500.50), never one (₹42,500.5).
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

function useWeddings() {
  return useQuery({
    queryKey: ['weddings'],
    refetchInterval: 60_000,
    queryFn: async () => {
      const res = await fetch('/api/admin/weddings', {
        credentials: 'include',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `Failed to load weddings (${res.status})`);
      }
      const json = (await res.json()) as { weddings: unknown[] };
      return (reviveTimestamps(json.weddings) as WeddingDocument[]).map(wedding => ({ ...wedding, primaryLocation: wedding.primaryLocation || (wedding as WeddingDocument & { eventLocation?: string }).eventLocation || '' }));
    },
  });
}

export default function WeddingsAdminPage() {
  const { data: weddings, isLoading, isError, error } = useWeddings();
  const listQueryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [selected, setSelected] = useState<WeddingDocument | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error';
  } | null>(null);

  // The open wedding lives in the URL (?open=<id>) so browser Back closes it
  // and refresh keeps it open.
  const openParam = searchParams.get('open');
  const openWedding = (wedding: WeddingDocument) => {
    setSelected(wedding);
    router.push(`/weddings?open=${encodeURIComponent(wedding.id)}`, { scroll: false });
  };
  const closeWedding = () => {
    setSelected(null);
    router.replace('/weddings', { scroll: false });
  };
  useEffect(() => {
    if (!openParam) { setSelected(null); return; }
    if (!weddings) return;
    const target = weddings.find((w) => w.id === openParam);
    if (target) setSelected(current => (current?.id === target.id ? current : target));
  }, [openParam, weddings]);

  const filtered = useMemo(() => {
    if (!weddings) return [];
    return weddings.filter((w) => {
      const buckets: Record<string, string[]> = {
        leads: ['inquiry', 'quotation_sent', 'quotation_accepted', 'advance_pending'],
        confirmed: ['active', 'completed', 'delivered'],
        waiting: ['quotation_sent', 'quotation_accepted', 'advance_pending'],
        done: ['completed', 'delivered'],
      };
      if (statusFilter && !(buckets[statusFilter] ?? [statusFilter]).includes(w.status)) return false;
      if (searchQ) {
        const q = searchQ.toLowerCase();
        return (
          w.brideName?.toLowerCase().includes(q) ||
          w.groomName?.toLowerCase().includes(q) ||
          w.customerName?.toLowerCase().includes(q) ||
          w.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [weddings, statusFilter, searchQ]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const statusCounts: Record<string, number> = {};
  (weddings ?? []).forEach((w) => {
    statusCounts[w.status] = (statusCounts[w.status] ?? 0) + 1;
  });
  const countOf = (...keys: string[]) => keys.reduce((sum, key) => sum + (statusCounts[key] ?? 0), 0);
  // Five plain buckets instead of every internal status. Each bucket answers
  // "whose move is it?" so the owner can find work quickly.
  const filterOptions: { value: string; label: string }[] = [
    { value: '', label: `All · ${weddings?.length ?? 0}` },
    { value: 'inquiry', label: `New enquiries · ${countOf('inquiry')}` },
    { value: 'waiting', label: `Waiting on couple · ${countOf('quotation_sent', 'quotation_accepted', 'advance_pending')}` },
    { value: 'active', label: `Confirmed · ${countOf('active')}` },
    { value: 'done', label: `Shot & delivered · ${countOf('completed', 'delivered')}` },
    { value: 'cancelled', label: `Cancelled · ${countOf('cancelled')}` },
  ];

  // When a wedding is selected, render the workspace INSTEAD of the list
  if (selected) {
    return (
      <>
        {toast && (
          <div
            className={cn(
              'fixed top-6 right-6 z-[100] flex items-center gap-3 px-5 py-3.5 rounded-xl text-sm font-medium shadow-2xl',
              toast.type === 'success'
                ? 'bg-[#0F1F18] border border-emerald-500/30 text-emerald-400'
                : 'bg-[#2A1414] border border-red-500/30 text-red-400',
            )}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <AlertCircle className="w-4 h-4" />
            )}
            {toast.message}
          </div>
        )}
        <WeddingDetail
          wedding={selected}
          onClose={closeWedding}
          onToast={(message, type) => setToast({ message, type })}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col h-full animate-fade-in">
      {toast && (
        <div
          className={cn(
            'fixed top-6 right-6 z-[100] flex items-center gap-3 px-5 py-3.5 rounded-xl text-sm font-medium shadow-2xl',
            toast.type === 'success'
              ? 'bg-[#0F1F18] border border-emerald-500/30 text-emerald-400'
              : 'bg-[#2A1414] border border-red-500/30 text-red-400',
          )}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <AlertCircle className="w-4 h-4" />
          )}
          {toast.message}
        </div>
      )}

      <AdminTopbar
        title="Weddings"
        actions={<a href="/new?kind=wedding" className="btn-primary">+ Add wedding</a>}
        sub={`${weddings?.length ?? 0} total · ${
          (weddings ?? []).filter((w) => w.status === 'inquiry').length
        } awaiting quotation`}
      />

      {/* Filter strip (matches design) */}
      <div
        className="flex flex-wrap items-center gap-[8px] shrink-0"
        style={{
          padding: '12px 28px',
          borderBottom: '1px solid rgba(255,255,255,0.12)',
        }}
      >
        {filterOptions.map((f) => {
          const active = statusFilter === f.value;
          return (
            <button
              key={f.value || 'all'}
              onClick={() => setStatusFilter(f.value)}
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
              {f.label}
            </button>
          );
        })}
        <div className="relative ml-auto min-w-[260px]">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 w-[14px] h-[14px]"
            style={{ color: '#8A8A95' }}
          />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search couples, customers…"
            className="w-full pl-9 pr-3 outline-none"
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

      {/* Inline error */}
      {isError && (
        <div
          className="flex items-center gap-2 mx-[28px] mt-[14px] px-4 py-3 text-sm text-red-200"
          style={{
            border: '1px solid rgba(201,90,79,0.4)',
            background: 'rgba(201,90,79,0.10)',
            borderRadius: 8,
          }}
        >
          <AlertCircle className="w-4 h-4" />
          <span>
            Could not load weddings
            {error instanceof Error ? `: ${error.message}` : '.'}
          </span>
        </div>
      )}

      <div className="flex-1 overflow-auto" style={{ padding: 22 }}>

      {/* Weddings table — design-aligned row pattern */}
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
            gridTemplateColumns: '2.2fr 1.4fr 1.2fr 1.4fr 1fr 72px',
            padding: '10px 22px',
            fontSize: 10,
            color: '#8A8A95',
            letterSpacing: '0.5px',
            textTransform: 'uppercase',
            fontWeight: 600,
            borderBottom: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <div>Couple</div>
          <div>Date · Location</div>
          <div>Stage</div>
          <div>Quotation · Payment</div>
          <div>Advance</div>
          <div></div>
        </div>

        {/* Rows */}
        {isLoading
          ? Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="grid items-center animate-pulse"
                style={{
                  gridTemplateColumns: '2.2fr 1.4fr 1.2fr 1.4fr 1fr 72px',
                  padding: '14px 22px',
                  borderBottom: '1px solid rgba(255,255,255,0.12)',
                }}
              >
                <div className="h-[14px] bg-white/[0.04] rounded col-span-6" />
              </div>
            ))
          : filtered.map((w, i) => {
              const initials = `${w.brideName?.[0] ?? '?'}${w.groomName?.[0] ?? '?'}`.toUpperCase();
              const stageTone = weddingStageTone(w.status);
              const date = w.weddingDate?.toDate?.();
              const total = w.quotation?.totalAmount ?? 0;
              const paid =
                w.advance?.status === 'paid' ? (w.advance.paidAmount ?? 0) : 0;
              const paidPct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
              return (
                <div
                  key={w.id}
                  className="studio-record-row studio-record-weddings grid items-center cursor-pointer transition-colors"
                  style={{
                    gridTemplateColumns: '2.2fr 1.4fr 1.2fr 1.4fr 1fr 72px',
                    padding: '14px 22px',
                    borderBottom:
                      i < filtered.length - 1
                        ? '1px solid rgba(255,255,255,0.12)'
                        : 'none',
                  }}
                  onClick={() => openWedding(w)}
                >
                  {/* Couple with avatar */}
                  <div className="flex items-center gap-[12px] min-w-0">
                    <div
                      className="flex items-center justify-center font-serif font-semibold text-[11px] shrink-0"
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 8,
                        background: weddingAvatarGradient(w.id),
                        color: '#C9A84C',
                      }}
                    >
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <button className="text-[13px] font-semibold text-left" style={{ color: '#F5F2EA' }} aria-label={`Open wedding for ${w.brideName} and ${w.groomName}`} onClick={(event) => { event.stopPropagation(); openWedding(w); }}>
                        {w.brideName} & {w.groomName}
                      </button>
                      <div className="text-[10.5px] mt-[2px]" style={{ color: '#A1A1AC' }}>
                        {w.customerName}
                      </div>
                    </div>
                  </div>

                  {/* Date · location */}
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
                    {w.primaryLocation && (
                      <div className="text-[10.5px] mt-[2px] truncate" style={{ color: '#A1A1AC' }}>
                        {w.primaryLocation}
                      </div>
                    )}
                  </div>

                  {/* Stage pill with dot */}
                  <div>
                    <span
                      className="inline-flex items-center gap-[6px] text-[10.5px] font-medium"
                      style={{
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: stageTone.bg,
                        color: stageTone.fg,
                      }}
                    >
                      <span
                        style={{
                          width: 5,
                          height: 5,
                          borderRadius: 999,
                          background: stageTone.fg,
                        }}
                      />
                      {WEDDING_STATUS_LABELS[w.status]}
                    </span>
                  </div>

                  {/* Quotation + payment progress bar */}
                  <div>
                    <div className="text-[12px] tabular-nums" style={{ color: '#F5F2EA' }}>
                      {total > 0 ? formatRupees(total) : <span className="italic" style={{ color: '#8A8A95' }}>Not sent</span>}
                    </div>
                    {total > 0 && (
                      <div className="flex items-center gap-[6px] mt-[6px]">
                        <div
                          className="h-[3px] rounded overflow-hidden"
                          style={{ width: 80, background: 'rgba(255,255,255,0.12)' }}
                        >
                          <div
                            className="h-full rounded"
                            style={{
                              width: `${paidPct}%`,
                              background: paidPct === 100 ? '#65B998' : '#C9A84C',
                            }}
                          />
                        </div>
                        <span className="text-[10px] tabular-nums" style={{ color: '#A1A1AC' }}>
                          {paidPct}% paid (advance)
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Advance */}
                  <div>
                    {w.advance?.status === 'paid' ? (
                      <div>
                        <span
                          className="text-[11.5px] font-mono tabular-nums"
                          style={{ color: '#65B998' }}
                        >
                          {formatRupees(w.advance?.paidAmount ?? 0)}
                        </span>
                        <div
                          className="text-[9.5px] uppercase font-semibold tracking-[0.4px] mt-[2px]"
                          style={{ color: '#65B998' }}
                        >
                          Paid
                        </div>
                      </div>
                    ) : w.advance?.status === 'requested' && w.advance?.amount != null ? (
                      <div>
                        <span
                          className="text-[11.5px] font-mono tabular-nums"
                          style={{ color: '#D89D5C' }}
                        >
                          {formatRupees(w.advance?.amount ?? 0)}
                        </span>
                        <div
                          className="text-[9.5px] uppercase font-semibold tracking-[0.4px] mt-[2px]"
                          style={{ color: '#D89D5C' }}
                        >
                          Due
                        </div>
                      </div>
                    ) : (
                      <span className="italic text-[11px]" style={{ color: '#8A8A95' }}>
                        Not set
                      </span>
                    )}
                  </div>

                  {/* delete + chevron */}
                  <div className="flex items-center justify-end gap-[2px]">
                    <DeleteRecordButton
                      compact
                      what={`the wedding of ${w.brideName ?? ''} & ${w.groomName ?? ''}`}
                      warning="All functions, quotation, installments, payments, crew assignments, deliveries and chat for this wedding will be removed."
                      endpoint="/api/admin/weddings"
                      body={{ weddingId: w.id }}
                      onError={(message) => setToast({ message, type: 'error' })}
                      onDeleted={async () => {
                        await listQueryClient.invalidateQueries({ queryKey: ['weddings'] });
                        setToast({ message: 'Wedding deleted', type: 'success' });
                      }}
                    />
                    <ChevronDown
                      style={{ color: '#8A8A95', transform: 'rotate(-90deg)', width: 14, height: 14 }}
                    />
                  </div>
                </div>
              );
            })}
        {!isLoading && filtered.length === 0 && (
          <div className="text-center py-16 text-gray-500">
            No weddings match the filters.
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

function TH({ children }: { children: React.ReactNode }) {
  return (
    <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
      {children}
    </th>
  );
}

// ═══════════════════════════════════════════════════════════════
// DETAIL SLIDE-OVER
// ═══════════════════════════════════════════════════════════════

type TabKey = 'overview' | 'events' | 'quotation' | 'payments' | 'chat';

function WeddingDetail({
  wedding,
  onClose,
  onToast,
}: {
  wedding: WeddingDocument;
  onClose: () => void;
  onToast: (m: string, t: 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<TabKey>('overview');
  const [live, setLive] = useState<WeddingDocument>(wedding);
  const [installments, setInstallments] = useState<InstallmentDocument[]>([]);
  const [installmentsStatus, setInstallmentsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [installmentLoadAttempt, setInstallmentLoadAttempt] = useState(0);
  const [overviewEvents, setOverviewEvents] = useState<WeddingEventDocument[] | undefined>();
  const [showRecordCash, setShowRecordCash] = useState(false);
  const [agreeing, setAgreeing] = useState(false);
  const queryClient = useQueryClient();
  const markCoupleAgreed = async () => {
    if (!window.confirm(`Record that ${live.brideName ?? 'the couple'} & ${live.groomName ?? ''} agreed to this quotation in person or by phone?`)) return;
    setAgreeing(true);
    try {
      await callFn('acceptQuotation', { weddingId: live.id, expectedVersion: live.quotation?.version ?? 0 });
      await queryClient.invalidateQueries({ queryKey: ['weddings'] });
      onToast('Quotation marked as accepted. Next: set the advance.', 'success');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Could not record the agreement.', 'error');
    } finally {
      setAgreeing(false);
    }
  };

  useEffect(() => {
    let active = true;
    if (tab === 'overview') {
      setOverviewEvents(undefined);
      adminGet(`/api/admin/wedding-events?weddingId=${encodeURIComponent(wedding.id)}`)
        .then(async response => {
          if (!response.ok) throw new Error('Functions unavailable');
          const body = await response.json();
          if (active) setOverviewEvents(reviveTimestamps(body.events) as WeddingEventDocument[]);
        })
        .catch(() => { if (active) setOverviewEvents(undefined); });
    }
    return () => { active = false; };
  }, [wedding.id, tab]);

  useEffect(() => {
    setInstallmentsStatus('loading');
    const unsub = onSnapshot(
      doc(clientDb, 'weddings', wedding.id),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setLive({ id: snap.id, ...data, primaryLocation: data.primaryLocation || data.eventLocation || '' } as WeddingDocument);
        }
      },
    );
    return () => unsub();
  }, [wedding.id]);

  useEffect(() => {
    const unsub = onSnapshot(
      query(
        collection(clientDb, 'installments'),
        where('weddingId', '==', wedding.id),
        orderBy('installmentNumber', 'asc'),
      ),
      (snap) => {
        setInstallments(snap.docs.map((d) => ({ id: d.id, ...d.data() } as InstallmentDocument)));
        setInstallmentsStatus('ready');
      },
      () => setInstallmentsStatus('error'),
    );
    return () => unsub();
  }, [wedding.id, installmentLoadAttempt]);

  // Hero KPIs
  const eventDate = live.weddingDate?.toDate?.();
  const daysToEvent = eventDate
    ? Math.max(0, calendarDaysUntil(eventDate) ?? 0)
    : null;
  const payment = weddingPaymentSummary({
    totalPaise: live.quotation?.totalAmount ?? 0,
    advance: live.advance,
    installments,
  });
  const total = payment.totalPaise;
  const paymentPct = payment.receivedPercent;
  const workflow = weddingWorkflow(live, overviewEvents);
  const initials =
    `${live.brideName?.[0] ?? '?'}${live.groomName?.[0] ?? '?'}`.toUpperCase();
  const stageTone = weddingStageTone(live.status);

  const TABS: { id: TabKey; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'events', label: 'Events' },
    { id: 'quotation', label: 'Price quote' },
    { id: 'payments', label: 'Payments' },
    { id: 'chat', label: 'Conversation' },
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
            Weddings · {live.brideName} & {live.groomName}
          </div>
          <div
            className="text-[11px] mt-[1px] truncate font-mono"
            style={{ color: '#A1A1AC' }}
          >
            #{shortId(live.id)} ·{' '}
            {live.createdAt?.toDate
              ? formatDate(live.createdAt.toDate())
              : '—'}
          </div>
        </div>
        {live.advance?.status !== 'paid' && (
          <RecordCashButton onClick={() => setShowRecordCash(true)} />
        )}
        <DeleteRecordButton
          what={`the wedding of ${live.brideName ?? ''} & ${live.groomName ?? ''}`}
          warning="All functions, quotation, installments, payments, crew assignments, deliveries and chat for this wedding will be removed."
          endpoint="/api/admin/weddings"
          body={{ weddingId: live.id }}
          onError={(message) => onToast(message, 'error')}
          onDeleted={async () => {
            await queryClient.invalidateQueries({ queryKey: ['weddings'] });
            onToast('Wedding deleted', 'success');
            onClose();
          }}
        />
        <button
          onClick={onClose}
          className="p-2 rounded-lg hover:bg-white/[0.06]"
          style={{ color: '#A1A1AC' }}
          aria-label="Back to weddings"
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
              background: weddingAvatarGradient(live.id),
              fontSize: 18,
              color: '#C9A84C',
              border: '1px solid rgba(201,168,76,0.2)',
            }}
          >
            {initials}
          </div>
          <div className="flex-1 min-w-0">
            <div
              className="font-display font-semibold tracking-[-0.4px] truncate"
              style={{ fontSize: 22, color: '#F5F2EA' }}
            >
              {live.brideName} & {live.groomName}
            </div>
            <div
              className="flex flex-wrap gap-[14px] mt-[4px] text-[11.5px]"
              style={{ color: '#A1A1AC' }}
            >
              {live.primaryLocation && (
                <span className="inline-flex items-center gap-[4px]">
                  <MapPin className="w-[11px] h-[11px]" />{' '}
                  {live.primaryLocation}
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
              <span
                className="inline-flex items-center gap-[6px] text-[10.5px] font-medium"
                style={{
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: stageTone.bg,
                  color: stageTone.fg,
                }}
              >
                <span
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: 999,
                    background: stageTone.fg,
                  }}
                />
                {WEDDING_STATUS_LABELS[live.status]}
              </span>
            </div>
          </div>
          <div className="flex gap-[24px]">
            <WeddingHeroKPI
              label="Quotation"
              value={total > 0 ? formatRupees(total) : '—'}
              color="#C9A84C"
            />
            <WeddingHeroKPI
              label="Payment"
              value={installmentsStatus === 'ready' ? `${paymentPct}%` : '—'}
              color="#65B998"
            />
            <WeddingHeroKPI
              label="Days to event"
              value={daysToEvent != null ? String(daysToEvent) : '—'}
              color="#C9A84C"
              big
            />
          </div>
        </div>
      </div>

      {tab === 'overview' && (
        <div className="studio-wedding-next">
          <div className="min-w-0"><span className="studio-kicker">YOUR NEXT STEP</span><p className="break-words">{workflow.next.detail}</p><div className="mt-2 flex flex-wrap gap-2 text-xs text-[#A1A1AC]"><span>Quote: {workflow.commercial.label}</span><span>Functions: {workflow.functions.label}</span><span>Delivery: {workflow.delivery.label}</span><span>Payment: {installmentsStatus === 'ready' ? `${paymentPct}% received` : installmentsStatus === 'error' ? 'Unavailable · open Payments to retry' : 'Checking…'}</span></div></div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {live.quotation?.status === 'sent' && live.status === 'quotation_sent' && (
              <button className="btn-primary" disabled={agreeing} onClick={() => void markCoupleAgreed()}>{agreeing ? 'Saving…' : 'Customer agreed — mark accepted'}</button>
            )}
            <button className={live.quotation?.status === 'sent' ? 'btn-ghost' : 'btn-primary'} onClick={() => setTab(workflow.next.tab)}>{workflow.next.label}</button>
          </div>
        </div>
      )}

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
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
            className="text-[12px] font-medium transition-colors"
            style={{
              padding: '12px 14px',
              color: tab === t.id ? '#C9A84C' : '#A1A1AC',
              borderBottom:
                tab === t.id
                  ? '2px solid #C9A84C'
                  : '2px solid transparent',
              marginBottom: -1,
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === 'chat' ? (
        <div className="flex-1 overflow-y-auto" style={{ padding: 22 }}>
          <WeddingChatTab wedding={live} />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {tab === 'overview' && (
            <><QuotePreview quotation={live.quotation}/><a className="text-sm text-gold underline" href={`/operations?parentType=wedding&parentId=${encodeURIComponent(live.id)}`}>Wedding costs, payments and profit</a><OverviewTab wedding={live} onToast={onToast} receivedPaise={installmentsStatus === 'ready' ? payment.receivedPaise : null} installmentCounts={installmentsStatus === 'ready' ? installmentCounts(installments) : null} /></>
          )}
          {tab === 'events' && (
            <EventsTab weddingId={live.id} onToast={onToast} />
          )}
          {tab === 'quotation' && (
            <QuotationTab
              wedding={live}
              onToast={(msg, t) => {
                onToast(msg, t);
                queryClient.invalidateQueries({ queryKey: ['weddings'] });
              }}
            />
          )}
          {tab === 'payments' && (
            <PaymentsTab
              wedding={live}
              installments={installments}
              installmentsStatus={installmentsStatus}
              onRetryInstallments={() => setInstallmentLoadAttempt((n) => n + 1)}
              onToast={(msg, t) => {
                onToast(msg, t);
                queryClient.invalidateQueries({ queryKey: ['weddings'] });
              }}
            />
          )}
        </div>
      )}
      {showRecordCash && (
        <RecordPaymentDialog
          parentType="wedding"
          parentId={live.id}
          advanceOpen={live.advance?.status !== 'paid'}
          advanceAmountPaise={live.advance?.amount ?? null}
          onClose={() => setShowRecordCash(false)}
          onRecorded={() => {
            void queryClient.invalidateQueries({ queryKey: ['weddings'] });
            onToast('Payment recorded — the couple’s app updates immediately', 'success');
          }}
        />
      )}
    </div>
  );
}

// ─── Wedding hero KPI tile ────────────────────────────────
function WeddingHeroKPI({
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

// ── Overview ───────────────────────────────────────────────

function installmentCounts(installments: InstallmentDocument[]) {
  // Count the live schedule instead of the parent's counters, which older
  // records never maintained.
  return { paid: installments.filter((i) => i.status === 'paid').length, total: installments.length };
}

function OverviewTab({
  wedding,
  onToast,
  receivedPaise,
  installmentCounts: counts,
}: {
  wedding: WeddingDocument;
  onToast: (m: string, t: 'success' | 'error') => void;
  receivedPaise: number | null;
  installmentCounts: { paid: number; total: number } | null;
}) {
  const functions = useWeddingEvents(wedding.id);
  const [savingDetails, setSavingDetails] = useState(false);
  const [studioNotes, setStudioNotes] = useState(wedding.adminNotes ?? '');
  const saveDetails = async (patch: { deliverables?: Record<string, boolean>; adminNotes?: string }, message: string) => {
    setSavingDetails(true);
    try {
      await callFn('updateWeddingDetails', { weddingId: wedding.id, ...patch });
      onToast(message, 'success');
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Could not save. Please try again.', 'error');
    } finally {
      setSavingDetails(false);
    }
  };
  const requestedFunctions = functions.data?.length ? functions.data : wedding.requestedEvents ?? [];
  const date = wedding.weddingDate?.toDate?.();
  const created = wedding.createdAt?.toDate?.();
  const updated = wedding.updatedAt?.toDate?.();
  const stage = weddingStageTone(wedding.status);
  const total = wedding.quotation?.totalAmount ?? 0;
  // Advance plus paid part payments, matching the Payment figure in the header.
  const paid = receivedPaise ?? (wedding.advance?.status === 'paid' ? wedding.advance?.paidAmount ?? 0 : 0);
  const paidPct = total > 0 ? Math.round((paid / total) * 100) : 0;

  const deliverables = [
    ['photos', 'Photos'],
    ['videos', 'Videos'],
    ['album', 'Album'],
    ['droneShots', 'Drone'],
    ['cinematicFilm', 'Cinematic'],
  ] as const;

  return (
    <div
      className="grid studio-workspace-grid"
      style={{
        gridTemplateColumns: 'minmax(0, 1fr) 340px',
        gap: 14,
        alignItems: 'start',
      }}
    >
      {/* LEFT COLUMN — main work surface */}
      <div className="space-y-[14px]">
        <WPanel title="Requested coverage">
          {functions.isError ? <p className="text-sm text-amber-200">Could not load function requirements. <button onClick={() => functions.refetch()} className="underline">Retry</button></p> : functions.isLoading ? <p className="text-sm text-gray-400">Loading function requirements…</p> : requestedFunctions.length ? requestedFunctions.map((event, index) => <div key={index} className="py-2 text-sm"><p>{event.customLabel || EVENT_LABELS[event.eventType] || event.eventType}</p><p className="text-gray-400">{requirementsSummary(event.serviceRequirements)}{event.coverageSide ? ` · ${event.coverageSide} side` : ''}</p></div>) : <p className="text-sm text-gray-400">Add functions to record requested services.</p>}
        </WPanel>
        {/* Wedding summary card */}
        <WPanel
          title="Wedding summary"
          right={
            <span
              className="inline-flex items-center gap-[6px] text-[10.5px] font-medium"
              style={{
                padding: '3px 8px',
                borderRadius: 999,
                background: stage.bg,
                color: stage.fg,
              }}
            >
              <span style={{ width: 5, height: 5, borderRadius: 999, background: stage.fg }} />
              {WEDDING_STATUS_LABELS[wedding.status]}
            </span>
          }
        >
          <div
            className="grid"
            style={{
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: 24,
              padding: '4px 0',
            }}
          >
            <KV label="Bride" value={wedding.brideName ?? '—'} />
            <KV label="Groom" value={wedding.groomName ?? '—'} />
            <KV label="Wedding date" value={date ? formatDate(date) : '—'} mono />
            <KV
              label="Days to event"
              value={
                date
                  ? String(
                      Math.max(
                        0,
                        calendarDaysUntil(date) ?? 0,
                      ),
                    )
                  : '—'
              }
              mono
              accent
            />
            <KV
              label="Venue"
              value={wedding.primaryLocation || '—'}
              span={2}
            />
          </div>
        </WPanel>

        {/* Couple / contacts card */}
        <WPanel title="Customer & contacts" sub="Primary booking contact + both sides of the family">
          {[
            { name: wedding.customerName, role: 'Booking contact', phone: wedding.customerPhone, accent: true, show: true },
            { name: wedding.brideName ?? 'Bride side', role: 'Bride side', phone: wedding.brideSideContact ?? '', accent: false, show: !!wedding.brideSideContact },
            { name: wedding.groomName ?? 'Groom side', role: 'Groom side', phone: wedding.groomSideContact ?? '', accent: false, show: !!wedding.groomSideContact },
          ]
            .filter((c) => c.show)
            .map((c, i) => (
              <ContactRow
                key={c.role}
                name={c.name}
                role={c.role}
                phone={c.phone}
                accent={c.accent}
                first={i === 0}
              />
            ))}
        </WPanel>

        {/* Deliverables */}
        <WPanel
          title="Deliverables"
          sub={`${deliverables.filter(([k]) => wedding.deliverables?.[k]).length} of ${deliverables.length} included · click to change`}
        >
          <div className="flex flex-wrap gap-[8px]" style={{ paddingTop: 4 }}>
            {deliverables.map(([key, label]) => {
              const on = Boolean(wedding.deliverables?.[key]);
              return (
                <button
                  type="button"
                  key={key}
                  aria-pressed={on}
                  disabled={savingDetails}
                  onClick={() => void saveDetails({ deliverables: { [key]: !on } }, `${label} ${on ? 'removed from' : 'added to'} this wedding`)}
                  className="text-[11.5px] font-medium"
                  style={{
                    padding: '6px 12px',
                    borderRadius: 999,
                    background: on ? 'rgba(201,168,76,0.10)' : 'rgba(255,255,255,0.035)',
                    border: `1px solid ${
                      on ? 'rgba(201,168,76,0.30)' : 'rgba(255,255,255,0.12)'
                    }`,
                    color: on ? '#C9A84C' : '#8A8A95',
                  }}
                >
                  {on ? '✓ ' : '+ '}
                  {label}
                </button>
              );
            })}
          </div>
        </WPanel>
      </div>

      {/* RIGHT COLUMN — at-a-glance side panels */}
      <div className="space-y-[14px]" style={{ position: 'sticky', top: 0 }}>
        <WPanel
          title="Quote & payments"
          right={
            total > 0 ? (
              <span
                className="font-mono tabular-nums text-[11px]"
                style={{ color: '#C9A84C' }}
              >
                {formatRupees(paid)} / {formatRupees(total)}
              </span>
            ) : null
          }
        >
          <div
            className="h-[5px] rounded mb-[14px] overflow-hidden"
            style={{ background: 'rgba(255,255,255,0.12)' }}
          >
            <div
              className="h-full"
              style={{
                width: total > 0 ? `${Math.min(100, paidPct)}%` : '0%',
                background: paidPct >= 100 ? '#65B998' : '#C9A84C',
              }}
            />
          </div>
          <KvSide label="Quotation" value={total > 0 ? formatRupees(total) : 'Not sent'} />
          <KvSide
            label="Advance status"
            value={humanize(wedding.advance?.status ?? 'not_requested')}
            valueColor={
              wedding.advance?.status === 'paid'
                ? '#65B998'
                : wedding.advance?.status === 'requested'
                  ? '#D89D5C'
                  : '#A1A1AC'
            }
          />
          <KvSide
            label="Installments paid"
            value={counts ? `${counts.paid} / ${counts.total}` : '—'}
            mono
          />
        </WPanel>

        <WPanel title="Notes">
          <p className="text-[11px] font-semibold uppercase tracking-[0.4px]" style={{ color: '#8A8A95' }}>From the couple</p>
          <p className="text-[12px] leading-[1.6] mb-3" style={{ color: '#A1A1AC', whiteSpace: 'pre-wrap' }}>
            {wedding.notes || 'No notes in their enquiry.'}
          </p>
          <label htmlFor={`studio-notes-${wedding.id}`} className="text-[11px] font-semibold uppercase tracking-[0.4px]" style={{ color: '#8A8A95' }}>Studio notes (not shown in the customer app)</label>
          <textarea
            id={`studio-notes-${wedding.id}`}
            className="input-base mt-1 w-full"
            rows={3}
            maxLength={4000}
            value={studioNotes}
            onChange={(e) => setStudioNotes(e.target.value)}
            placeholder="For your team: reminders, family requests, venue details…"
          />
          {studioNotes.trim() !== (wedding.adminNotes ?? '').trim() && (
            <button type="button" className="btn-primary mt-2" disabled={savingDetails} onClick={() => void saveDetails({ adminNotes: studioNotes }, 'Studio notes saved')}>
              {savingDetails ? 'Saving…' : 'Save notes'}
            </button>
          )}
        </WPanel>

        <WPanel title="Record">
          <KvSide label="Created" value={created ? formatDateTime(created) : '—'} mono />
          <KvSide label="Updated" value={updated ? formatDateTime(updated) : '—'} mono />
          <KvSide label="ID" value={shortId(wedding.id)} mono />
        </WPanel>
      </div>
    </div>
  );
}

// ─── Wedding tab UI primitives ──────────────────────────────
function WPanel({
  title,
  sub,
  right,
  children,
}: {
  title: string;
  sub?: string;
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
        <div>
          <div className="font-semibold" style={{ fontSize: 13, color: '#F5F2EA' }}>
            {title}
          </div>
          {sub && (
            <div className="text-[11px] mt-[2px]" style={{ color: '#A1A1AC' }}>
              {sub}
            </div>
          )}
        </div>
        {right}
      </div>
      <div style={{ padding: '14px 18px' }}>{children}</div>
    </div>
  );
}

function KV({
  label,
  value,
  mono = false,
  accent = false,
  span = 1,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  accent?: boolean;
  span?: 1 | 2;
}) {
  return (
    <div style={{ gridColumn: span === 2 ? 'span 2' : 'auto' }}>
      <div
        className="font-semibold uppercase tracking-[0.5px]"
        style={{ fontSize: 10, color: '#A1A1AC' }}
      >
        {label}
      </div>
      <div
        className={mono ? 'tabular-nums font-mono' : 'tabular-nums'}
        style={{
          fontSize: 14,
          fontWeight: 500,
          marginTop: 4,
          color: accent ? '#C9A84C' : '#F5F2EA',
        }}
      >
        {value}
      </div>
    </div>
  );
}

function KvSide({
  label,
  value,
  valueColor,
  mono = false,
}: {
  label: string;
  value: string;
  valueColor?: string;
  mono?: boolean;
}) {
  return (
    <div className="flex justify-between items-center" style={{ padding: '7px 0' }}>
      <span className="text-[11.5px]" style={{ color: '#A1A1AC' }}>
        {label}
      </span>
      <span
        className={mono ? 'tabular-nums font-mono text-[11.5px]' : 'tabular-nums text-[11.5px] font-medium'}
        style={{ color: valueColor ?? '#F5F2EA' }}
      >
        {value}
      </span>
    </div>
  );
}

function ContactRow({
  name,
  role,
  phone,
  accent = false,
  first = false,
}: {
  name: string;
  role: string;
  phone: string;
  accent?: boolean;
  first?: boolean;
}) {
  return (
    <div
      className="flex items-center gap-[12px]"
      style={{
        padding: '12px 0',
        borderTop: first ? 'none' : '1px solid rgba(255,255,255,0.12)',
      }}
    >
      <div
        className="flex items-center justify-center font-bold shrink-0"
        style={{
          width: 32,
          height: 32,
          borderRadius: 999,
          background: accent ? 'rgba(201,168,76,0.15)' : 'rgba(255,255,255,0.05)',
          color: accent ? '#C9A84C' : '#A1A1AC',
          fontSize: 11,
        }}
      >
        {name
          .split(' ')
          .slice(0, 2)
          .map((p) => p[0]?.toUpperCase() ?? '')
          .join('')}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[12.5px] font-medium truncate" style={{ color: '#F5F2EA' }}>
          {name}
        </div>
        <div className="text-[11px] mt-[1px]" style={{ color: '#A1A1AC' }}>
          {role}
        </div>
      </div>
      <a
        href={`tel:${phone}`}
        className="text-[11.5px] font-mono tabular-nums hover:underline"
        style={{ color: '#C9A84C' }}
      >
        {phone}
      </a>
    </div>
  );
}

// ── Events ─────────────────────────────────────────────────

/** Prefer live → next upcoming → most recent past → first. */
function pickDefaultExpandedEventId(
  events: WeddingEventDocument[],
): string | null {
  if (events.length === 0) return null;
  const live = events.find((e) => e.status === 'in_progress');
  if (live) return live.id;
  const now = Date.now();
  const upcoming = events.find((e) => {
    const d = e.eventDate?.toDate?.();
    return d != null && d.getTime() >= now;
  });
  if (upcoming) return upcoming.id;
  for (let i = events.length - 1; i >= 0; i--) {
    const d = events[i].eventDate?.toDate?.();
    if (d && d.getTime() < now) return events[i].id;
  }
  return events[0].id;
}

function useWeddingEvents(weddingId: string) {
  return useQuery<WeddingEventDocument[]>({
    queryKey: ['wedding-events', weddingId],
    queryFn: async () => {
      const response = await fetch('/api/admin/wedding-events?weddingId=' + encodeURIComponent(weddingId), { credentials: 'include', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load functions');
      return reviveTimestamps(data.events);
    },
    refetchInterval: 15000,
  });
}

function EventsTab({
  weddingId,
  onToast,
}: {
  weddingId: string;
  onToast: (m: string, t: 'success' | 'error') => void;
}) {
  const [events, setEvents] = useState<WeddingEventDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<'new' | WeddingEventDocument | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const seededExpand = useRef(false);

  useEffect(() => {
    seededExpand.current = false;
    setExpandedId(null);
  }, [weddingId]);

  const eventQuery = useWeddingEvents(weddingId);
  const queryClient = useQueryClient();
  useEffect(() => {
    const next = eventQuery.data ?? [];
    setEvents(next);
    setLoading(eventQuery.isLoading);
    if (!seededExpand.current && next.length > 0) {
      setExpandedId(pickDefaultExpandedEventId(next));
      seededExpand.current = true;
    }
  }, [eventQuery.data, eventQuery.isLoading]);

  const coverage = coverageHours(events);
  const upcoming = events.filter((event) => {
    const date = event.eventDate?.toDate?.();
    return date && date.getTime() > Date.now();
  }).length;
  const crew = events.reduce((count, event) => count +
    (event.brideSide?.photographerIds?.length ?? 0) +
    (event.brideSide?.videographerIds?.length ?? 0) +
    (event.brideSide?.teamLeadId ? 1 : 0) +
    (event.groomSide?.photographerIds?.length ?? 0) +
    (event.groomSide?.videographerIds?.length ?? 0) +
    (event.groomSide?.teamLeadId ? 1 : 0), 0);

  return (
    <section className="wedding-events" aria-label="Wedding functions">
      <header className="wedding-events-header">
        <div className="min-w-0">
          <p className="wedding-events-kicker">WEDDING WORKSPACE / FUNCTIONS</p>
          <h2>Events</h2>
          <p>Plan each function, manage the crew, and track the work through delivery.</p>
        </div>
        <button type="button" onClick={() => setEditor('new')} className="wedding-events-add">
          <Plus className="w-4 h-4" aria-hidden="true" /> Add function
        </button>
      </header>

      <div className="wedding-events-summary" aria-label="Function overview">
        <div><strong>{events.length}</strong><span>Functions</span></div>
        <div><strong>{upcoming}</strong><span>Upcoming</span></div>
        <div><strong>{coverage.scheduledCount ? coverage.hours.toFixed(1) : '—'}</strong><span>Coverage hours</span></div>
        <div><strong>{crew}</strong><span>Crew assignments</span></div>
      </div>

      {eventQuery.isError && (
        <div role="alert" className="wedding-events-error">
          Could not load functions. <button onClick={() => eventQuery.refetch()}>Try again</button>
        </div>
      )}

      <div className="wedding-events-list-head">
        <div><h3>Function timeline</h3><p>Select a function to manage its work.</p></div>
        <span>{events.length} {events.length === 1 ? 'function' : 'functions'}</span>
      </div>
      {loading ? (
        <div className="wedding-events-empty">Loading functions…</div>
      ) : events.length === 0 ? (
        <div className="wedding-events-empty">
          <Calendar className="w-8 h-8" aria-hidden="true" />
          <h3>No functions yet</h3>
          <p>Add the first function to start planning the wedding.</p>
          <button type="button" className="wedding-events-add" onClick={() => setEditor('new')}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Add function
          </button>
        </div>
      ) : (
        <div className="wedding-events-list">
          {events.map((event, index) => (
            <EventDetail
              key={event.id}
              weddingId={weddingId}
              event={event}
              sequence={index + 1}
              expanded={expandedId === event.id}
              onToggle={() => setExpandedId((current) => current === event.id ? null : event.id)}
              onEdit={() => setEditor(event)}
              onToast={onToast}
            />
          ))}
        </div>
      )}

      {editor && (
        <EventEditorModal
          weddingId={weddingId}
          event={editor === 'new' ? null : editor}
          onClose={() => setEditor(null)}
          onSaved={(savedId) => {
            if (editor === 'new') setExpandedId(savedId);
            onToast(editor === 'new' ? 'Function added' : 'Function updated', 'success');
            setEditor(null);
            void queryClient.invalidateQueries({ queryKey: ['wedding-events', weddingId] });
          }}
          onError={(message) => onToast(message, 'error')}
        />
      )}
    </section>
  );
}

type EventArea = 'plan' | 'day' | 'process' | 'deliver';
const EVENT_AREAS: { id: EventArea; number: string; label: string; hint: string }[] = [
  { id: 'plan', number: '01', label: 'Plan', hint: 'Crew & gear' },
  { id: 'day', number: '02', label: 'Event day', hint: 'Progress & chat' },
  { id: 'process', number: '03', label: 'Post-production', hint: 'Tasks & storage' },
  { id: 'deliver', number: '04', label: 'Delivery', hint: 'Files & albums' },
];

function EventDetail({
  weddingId,
  event,
  sequence,
  expanded,
  onToggle,
  onEdit,
  onToast,
}: {
  weddingId: string;
  event: WeddingEventDocument;
  sequence: number;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onToast: (m: string, t: 'success' | 'error') => void;
}) {
  const [teamModal, setTeamModal] = useState<null | 'bride' | 'groom'>(null);
  const [area, setArea] = useState<EventArea>(() =>
    event.status === 'delivered' ? 'deliver'
      : event.status === 'completed' ? 'process'
        : event.status === 'in_progress' ? 'day' : 'plan',
  );
  const [deleting, setDeleting] = useState(false);
  const queryClient = useQueryClient();
  const date = event.eventDate?.toDate?.();
  const title = event.customLabel || EVENT_LABELS[event.eventType] || event.eventType;
  const timeLabel = event.startTime && event.endTime
    ? `${event.startTime}–${event.endTime}`
    : 'Time not set';
  const crewCount = ['brideSide', 'groomSide'].reduce((count, side) => {
    const team = event[side as 'brideSide' | 'groomSide'];
    return count + (team?.photographerIds?.length ?? 0) + (team?.videographerIds?.length ?? 0) + (team?.teamLeadId ? 1 : 0);
  }, 0);

  async function handleDelete() {
    if (!window.confirm(`Delete ${title}?\n\nThis cannot be undone.`)) return;
    setDeleting(true);
    try {
      const response = await fetch('/api/admin/wedding-events?weddingId=' + encodeURIComponent(weddingId) + '&eventId=' + encodeURIComponent(event.id), { method: 'DELETE', credentials: 'include' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not delete the function');
      void queryClient.invalidateQueries({ queryKey: ['wedding-events', weddingId] });
      onToast('Function deleted', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete', 'error');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <article className={cn('wedding-event', expanded && 'is-open')}>
      <div className="wedding-event-top">
        <button type="button" className="wedding-event-open" onClick={onToggle} aria-expanded={expanded} aria-controls={`event-content-${event.id}`}>
          <span className="wedding-event-date" aria-hidden="true">
            <span>{date ? date.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase() : `#${sequence}`}</span>
            <strong>{date ? date.getDate() : '—'}</strong>
          </span>
          <span className="wedding-event-name">
            <span className="wedding-event-sequence">FUNCTION {String(sequence).padStart(2, '0')}</span>
            <strong>{title}</strong><span className="wedding-event-meta">{requirementsSummary(event.serviceRequirements)}{event.coverageSide ? ` · ${event.coverageSide} side` : ''}</span>
            <span className="wedding-event-meta">
              {date ? formatDate(date) : 'Date to be set'} · {timeLabel}
            </span>
            <span className="wedding-event-meta wedding-event-location"><MapPin className="w-3.5 h-3.5" aria-hidden="true" />{event.location || 'Add a venue'}</span>
          </span>
          <ChevronDown className={cn('wedding-event-chevron', expanded && 'is-open')} aria-hidden="true" />
        </button>
        <div className="wedding-event-actions">
          <span className="wedding-event-status">{humanize(event.status)}</span>
          <button type="button" onClick={onEdit} aria-label={`Edit ${title}`} title={`Edit ${title}`}><Pencil className="w-4 h-4" /></button>
          <button type="button" onClick={handleDelete} disabled={deleting} aria-label={`Delete ${title}`} title={`Delete ${title}`}><Trash2 className="w-4 h-4" /></button>
        </div>
      </div>

      {expanded && (
        <div id={`event-content-${event.id}`} className="wedding-event-body">
          {event.notes?.trim() && <p className="wedding-event-note"><strong>Function note</strong>{event.notes}</p>}
          <div className="wedding-event-quickline">
            <span><UsersIcon className="w-4 h-4" aria-hidden="true" /> {crewCount ? `${crewCount} crew assignments` : 'Crew not assigned'}</span>
            <span><CheckCircle2 className="w-4 h-4" aria-hidden="true" /> {event.progress?.stage ? humanize(event.progress.stage) : 'Progress not started'}</span>
          </div>
          <nav className="wedding-event-phases" aria-label={`${title} work areas`}>
            {EVENT_AREAS.map((item) => (
              <button key={item.id} type="button" onClick={() => setArea(item.id)} aria-current={area === item.id ? 'step' : undefined} className={cn('wedding-event-phase', area === item.id && 'is-active')}>
                <span className="wedding-event-phase-number">{item.number}</span>
                <span className="wedding-event-phase-copy"><strong>{item.label}</strong><small>{item.hint}</small></span>
              </button>
            ))}
          </nav>
          <div className="wedding-event-workspace">
            {area === 'plan' && (
              <>
                <div className="wedding-event-workspace-intro"><h4>Plan the function</h4><p>Choose people from Crew for this function, then prepare the gear. Each function has its own team.</p></div>
                <div className="wedding-event-team-grid">
                  {(['bride', 'groom'] as const).map((side) => {
                    const team = side === 'bride' ? event.brideSide : event.groomSide;
                    return (
                      <section key={side} className="wedding-event-team-card">
                        <div className="wedding-event-team-card-head"><h5>{side === 'bride' ? 'Bride side' : 'Groom side'}</h5><button type="button" onClick={() => setTeamModal(side)}>Assign team</button></div>
                        <dl>
                          <div><dt>Lead</dt><dd>{team?.teamLeadName || 'No lead assigned to this function'}</dd></div>
                          <div><dt>Photo</dt><dd>{team?.photographerNames?.length ? team.photographerNames.join(', ') : 'Not assigned'}</dd></div>
                          <div><dt>Video</dt><dd>{team?.videographerNames?.length ? team.videographerNames.join(', ') : 'Not assigned'}</dd></div>
                        </dl>
                      </section>
                    );
                  })}
                </div>
                <div className="wedding-event-subpanel"><WeddingGearPanel weddingId={weddingId} eventId={event.id} onToast={onToast} /></div>
              </>
            )}
            {area === 'day' && (
              <>
                <div className="wedding-event-workspace-intro"><h4>Run the event day</h4><p>Keep the stage up to date and coordinate with the crew.</p></div>
                <div className="wedding-event-subpanel"><h5>Live progress</h5><StageStepper progress={event.progress} target={{ kind: 'weddingEvent', weddingId, eventId: event.id }} onToast={onToast} onUpdated={() => void queryClient.invalidateQueries({ queryKey: ['wedding-events', weddingId] })} nativePicker /></div>
                <div className="wedding-event-subpanel"><EventCrewChat weddingId={weddingId} eventId={event.id} /></div>
              </>
            )}
            {area === 'process' && (
              <>
                <div className="wedding-event-workspace-intro"><h4>Post-production</h4><p>Give each task an owner and keep the files easy to find.</p></div>
                <div className="wedding-event-subpanel"><WorkAssignmentsPanel target={{ kind: 'weddingEvent', weddingId, eventId: event.id }} onToast={onToast} /></div>
                <div className="wedding-event-subpanel"><StorageRecordPanel target={{ kind: 'weddingEvent', weddingId, eventId: event.id }} onToast={onToast} /></div>
              </>
            )}
            {area === 'deliver' && (
              <>
                <div className="wedding-event-workspace-intro"><h4>Deliver to the couple</h4><p>Manage files, album, and disk handover in one place.</p></div>
                <div className="wedding-event-subpanel"><EventDeliveryPanel weddingId={weddingId} eventId={event.id} onToast={onToast} /></div>
                <div className="wedding-event-subpanel"><h5>Album</h5><LifecycleStepper track="album" lifecycle={event.album as never} target={{ kind: 'weddingEvent', weddingId, eventId: event.id }} onToast={onToast} onUpdated={() => void queryClient.invalidateQueries({ queryKey: ['wedding-events', weddingId] })} /></div>
                <div className="wedding-event-subpanel"><h5>Disk delivery</h5><LifecycleStepper track="diskDelivery" lifecycle={event.diskDelivery as never} target={{ kind: 'weddingEvent', weddingId, eventId: event.id }} onToast={onToast} onUpdated={() => void queryClient.invalidateQueries({ queryKey: ['wedding-events', weddingId] })} /></div>
              </>
            )}
          </div>
        </div>
      )}

      {teamModal && (
        <TeamAssignModal
          weddingId={weddingId}
          event={event}
          side={teamModal}
          onClose={() => setTeamModal(null)}
          onSaved={() => {
            setTeamModal(null);
            void queryClient.invalidateQueries({ queryKey: ['wedding-events', weddingId] });
            onToast(`${teamModal === 'bride' ? 'Bride' : 'Groom'} side team saved`, 'success');
          }}
        />
      )}
    </article>
  );
}

// ── Event Editor Modal ─────────────────────────────────────

const EVENT_TYPE_OPTIONS = Object.entries(CATALOGUE_EVENTS).map(([value,label])=>({value,label}));

function dateInputValue(d: Date | null): string {
  if (!d) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function EventEditorModal({
  weddingId,
  event,
  onClose,
  onSaved,
  onError,
}: {
  weddingId: string;
  event: WeddingEventDocument | null;
  onClose: () => void;
  onSaved: (eventId: string) => void;
  onError: (msg: string) => void;
}) {
  const isEdit = event !== null;
  const [eventId] = useState(() => event?.id ?? crypto.randomUUID());
  const initialDate = event?.eventDate?.toDate?.() ?? null;
  const [serviceRequirements,setServiceRequirements] = useState<ServiceRequirements>(event?.serviceRequirements ?? {});
  const [coverageSide,setCoverageSide] = useState<CoverageSide | undefined>(event?.coverageSide ?? undefined);
  const [eventType, setEventType] = useState<string>(
    event?.eventType ?? 'engagement',
  );
  const [customLabel, setCustomLabel] = useState<string>(
    event?.customLabel ?? '',
  );
  const [dateStr, setDateStr] = useState<string>(dateInputValue(initialDate));
  const [startTime, setStartTime] = useState<string>(event?.startTime ?? '17:00');
  const [endTime, setEndTime] = useState<string>(event?.endTime ?? '22:00');
  const [location, setLocation] = useState<string>(event?.location ?? '');
  const [notes, setNotes] = useState<string>(event?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const dialog = useDialog(() => { if (!saving) onClose(); });

  const canSave =
    !saving &&
    !!eventType &&
    !!dateStr &&
    !!startTime &&
    !!endTime &&
    (eventType !== 'other' || customLabel.trim().length > 0) &&
    location.trim().length > 0;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    try {
      const response = await fetch('/api/admin/wedding-events', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weddingId, eventId, create: !isEdit, eventType, customLabel: eventType === 'other' ? customLabel : '', serviceRequirements, coverageSide: coverageSide ?? null, date: dateStr, startTime, endTime, location, notes }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save the function.');
      onSaved(eventId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save';
      onError(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-50 animate-fade-in"
        onClick={onClose}
      />
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="function-editor-title" aria-describedby="function-editor-help" className="wedding-function-editor fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[60] w-[calc(100%-24px)] max-w-md max-h-[calc(100dvh-24px)] overflow-y-auto bg-[#121214] border border-[#2A2A3A] rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 h-14 border-b border-[#2A2A3A]">
          <h3 id="function-editor-title" className="text-sm font-semibold text-[#F5F2EA]">
            {isEdit ? 'Edit function' : 'Add function'}
          </h3>
          <button
            onClick={onClose}
            aria-label="Close function editor"
            className="p-1.5 rounded hover:bg-white/10 text-gray-400 hover:text-[#F5F2EA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p id="function-editor-help" className="text-sm text-[#A1A1AC]">Set the date, time, and venue. You can assign the crew after saving.</p>
          <div className="grid grid-cols-2 gap-3 wedding-function-editor-grid">
            <div>
              <label htmlFor="function-type" className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">Type</label>
              <select id="function-type"
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
              >
                {EVENT_TYPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="function-date" className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">Date</label>
              <input id="function-date"
                type="date"
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
              />
            </div>
          </div>

          <ShootRequirements type={eventType} value={serviceRequirements} onChange={setServiceRequirements} side={coverageSide} onSideChange={setCoverageSide}/>
          {eventType === 'other' && (
            <div>
              <label htmlFor="function-label" className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">Custom label</label>
              <input id="function-label"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="e.g. Cocktail Night"
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 wedding-function-editor-grid">
            <div>
              <label htmlFor="function-start" className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">Start time</label>
              <input id="function-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
              />
            </div>
            <div>
              <label htmlFor="function-end" className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">End time</label>
              <input id="function-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
              />
            </div>
          </div>

          <div>
            <label htmlFor="function-location" className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">Location</label>
              <input id="function-location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Venue name or address"
              className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50"
            />
          </div>

          <div>
            <label htmlFor="function-notes" className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">Notes (optional)</label>
              <textarea id="function-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything specific about this event"
              className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50 min-h-[60px]"
            />
          </div>
        </div>

        <div className="wedding-function-editor-actions flex justify-end gap-2 px-5 py-4 border-t border-[#2A2A3A]">
          <button
            onClick={onClose}
            className="btn-ghost py-2 px-4 text-sm"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!canSave}
            className="btn-gold py-2 px-4 text-sm flex items-center gap-2 disabled:opacity-40"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving…
              </>
            ) : isEdit ? (
              'Save changes'
            ) : (
              'Add function'
            )}
          </button>
        </div>
      </div>
    </>
  );
}

// ── Quotation ──────────────────────────────────────────────

function QuotationTab({
  wedding,
  onToast,
}: {
  wedding: WeddingDocument;
  onToast: (m: string, t: 'success' | 'error') => void;
}) {
  const [events, setEvents] = useState<WeddingEventDocument[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState(wedding.quotation?.notes ?? '');
  const [travelRupees,setTravelRupees] = useState(() => String((wedding.quotation?.lineItems?.find(item=>item.label==='Travel')?.amount ?? 0)/100));
  const [sending, setSending] = useState(false);

  const eventQuery = useWeddingEvents(wedding.id);
  useEffect(() => {
    const arr = eventQuery.data ?? [];
    setEvents(arr);
    setPrices(prev => {
      const next = { ...prev };
      for (const event of arr) if (next[event.id] === undefined) next[event.id] = event.quotedPrice != null ? String(event.quotedPrice / 100) : '';
      return next;
    });
  }, [eventQuery.data]);

  const totalPaise = useMemo(() => {
    return events.reduce((acc, e) => {
      const val = parseFloat(prices[e.id] ?? '0');
      if (isNaN(val) || val < 0) return acc;
      return acc + Math.round(val * 100);
    }, Math.round((Number(travelRupees)||0)*100));
  }, [events, prices, travelRupees]);

  async function handleSend() {
    if (!Number.isFinite(Number(travelRupees)) || Number(travelRupees)<0) {onToast('Enter a valid travel charge.','error');return;}
    if (totalPaise <= 0) {
      onToast('Set a price for at least one event', 'error');
      return;
    }
    setSending(true);
    try {
      await callFn('sendQuotation', {
        weddingId: wedding.id,
        totalAmount: totalPaise,
        travelAmount: Math.round(Number(travelRupees)*100),
        notes,
        eventPrices: events.map((e) => ({
          eventId: e.id,
          price: Math.round(parseFloat(prices[e.id] || '0') * 100) || 0,
        })),
      });
      onToast('Quotation sent to customer', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send';
      onToast(msg, 'error');
    } finally {
      setSending(false);
    }
  }

  const quote = wedding.quotation;
  const currentDiscountPaise = (quote as unknown as { discount?: { amountPaise?: number } | null }).discount?.amountPaise ?? 0;
  const status = (quote.status ?? 'draft').toLowerCase();
  if (status === 'accepted') return <div className="space-y-4"><QuotePreview quotation={quote}/><WeddingDiscountPanel wedding={wedding} onToast={onToast}/></div>;
  const statusTone =
    status === 'accepted'
      ? { bg: 'rgba(62,157,124,0.12)', fg: '#65B998' }
      : status === 'sent'
        ? { bg: 'rgba(201,168,76,0.12)', fg: '#C9A84C' }
        : { bg: 'rgba(255,255,255,0.05)', fg: '#A1A1AC' };

  return (
    <div
      className="grid studio-workspace-grid"
      style={{
        gridTemplateColumns: 'minmax(0, 1fr) 340px',
        gap: 14,
        alignItems: 'start',
      }}
    >
      {/* LEFT — line items + notes */}
      <div className="space-y-[14px]">
        <WPanel
          title="Line items"
          sub="Per-event pricing (₹)"
          right={
            <div className="flex items-center gap-3">
              <span className="text-[11px]" style={{ color: '#A1A1AC' }}>
                {events.length} {events.length === 1 ? 'event' : 'events'}
              </span>

            </div>
          }
        >
          {events.length === 0 ? (
            <p className="text-[11.5px] italic" style={{ color: '#A1A1AC' }}>
              No events yet — add events on the Events tab first.
            </p>
          ) : (
            <div>
              {/* Header row */}
              <div
                className="grid items-center"
                style={{
                  gridTemplateColumns: '1fr 100px 140px',
                  padding: '8px 0',
                  fontSize: 10,
                  color: '#8A8A95',
                  letterSpacing: '0.5px',
                  textTransform: 'uppercase',
                  fontWeight: 600,
                  borderBottom: '1px solid rgba(255,255,255,0.12)',
                }}
              >
                <div>Function</div>
                <div>Date</div>
                <div className="text-right">Price (₹)</div>
              </div>
              {events.map((e, i) => (
                <div
                  key={e.id}
                  className="grid items-center"
                  style={{
                    gridTemplateColumns: '1fr 100px 140px',
                    padding: '12px 0',
                    borderBottom:
                      i < events.length - 1
                        ? '1px solid rgba(255,255,255,0.12)'
                        : 'none',
                  }}
                >
                  <div>
                    <div
                      className="text-[12.5px] font-medium"
                      style={{ color: '#F5F2EA' }}
                    >
                      {e.customLabel || EVENT_LABELS[e.eventType] || e.eventType}
                    </div>
                    {e.startTime && (
                      <div
                        className="text-[10.5px] mt-[2px]"
                        style={{ color: '#A1A1AC' }}
                      >
                        {e.startTime} – {e.endTime}
                      </div>
                    )}
                  </div>
                  <div
                    className="text-[11.5px] tabular-nums"
                    style={{ color: '#A1A1AC' }}
                  >
                    {e.eventDate?.toDate
                      ? formatDate(e.eventDate.toDate())
                      : '—'}
                  </div>
                  <div className="relative">
                    <IndianRupee
                      className="w-[12px] h-[12px] absolute left-[10px] top-1/2 -translate-y-1/2"
                      style={{ color: '#8A8A95' }}
                    />
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={prices[e.id] ?? ''}
                      placeholder="0"
                      onChange={(ev) =>
                        setPrices((p) => ({ ...p, [e.id]: ev.target.value }))
                      }
                      className="w-full outline-none tabular-nums"
                      style={{
                        background: 'rgba(255,255,255,0.035)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 8,
                        padding: '6px 12px 6px 28px',
                        fontSize: 12.5,
                        color: '#F5F2EA',
                        textAlign: 'right',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </WPanel>

        <WPanel title="Client travel charge" sub="Added once to this quotation; record studio travel costs separately in Operations.">
          <label htmlFor="wedding-travel" className="text-sm text-gray-300">Travel (₹)</label><input id="wedding-travel" type="number" min="0" step="0.01" value={travelRupees} onChange={event=>setTravelRupees(event.target.value)} className="input-base mt-2"/>
        </WPanel>
        <WPanel title="Notes to customer" sub="Shown alongside the quotation">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="What's included, timeline, any caveats…"
            className="w-full outline-none"
            style={{
              background: 'rgba(255,255,255,0.035)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 8,
              padding: '12px 14px',
              fontSize: 12.5,
              color: '#F5F2EA',
              minHeight: 100,
              resize: 'vertical',
              lineHeight: 1.5,
            }}
          />
        </WPanel>
      </div>

      {/* RIGHT — summary + send action */}
      <div className="space-y-[14px]" style={{ position: 'sticky', top: 0 }}>
        <WPanel
          title={`Quotation v${quote.version}`}
          right={
            <span
              className="text-[10.5px] font-medium uppercase tracking-[0.5px]"
              style={{
                padding: '3px 8px',
                borderRadius: 999,
                background: statusTone.bg,
                color: statusTone.fg,
              }}
            >
              {status}
            </span>
          }
        >
          <div className="text-[10.5px] uppercase tracking-[0.5px] font-semibold" style={{ color: '#A1A1AC' }}>
            Total
          </div>
          <div
            className="font-display tabular-nums tracking-[-0.5px]"
            style={{ fontSize: 32, fontWeight: 600, marginTop: 6, color: '#C9A84C' }}
          >
            {formatRupees(totalPaise)}
          </div>
          <div className="text-[11px] mt-[2px]" style={{ color: '#A1A1AC' }}>
            {events.length} {events.length === 1 ? 'event' : 'events'} priced
          </div>
          {currentDiscountPaise ? (
            <p className="text-[11px] mt-[6px]" style={{ color: '#D89D5C' }}>
              The current {formatRupees(currentDiscountPaise)} discount is removed when you send a new version. Apply it again after sending if it still applies.
            </p>
          ) : null}

          <div
            style={{
              height: 1,
              background: 'rgba(255,255,255,0.12)',
              margin: '14px 0',
            }}
          />

          {quote.sentAt?.toDate && (
            <KvSide
              label="Last sent"
              value={formatDateTime(quote.sentAt.toDate())}
              mono
            />
          )}
          {quote.acceptedAt?.toDate && (
            <KvSide
              label="Accepted"
              value={formatDateTime(quote.acceptedAt.toDate())}
              valueColor="#65B998"
              mono
            />
          )}
          <KvSide
            label="Customer"
            value={wedding.customerName}
          />

          <button
            onClick={handleSend}
            disabled={sending || totalPaise <= 0}
            className="w-full flex items-center justify-center gap-[8px] disabled:opacity-50"
            style={{
              marginTop: 14,
              padding: '11px 16px',
              background: '#C9A84C',
              color: '#1a1408',
              border: 'none',
              borderRadius: 8,
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            {sending ? (
              <>
                <Loader2 className="w-[14px] h-[14px] animate-spin" />
                Sending…
              </>
            ) : (
              <>
                <Send className="w-[14px] h-[14px]" />
                {wedding.status === 'inquiry'
                  ? 'Send Quotation'
                  : 'Send Revised Quotation'}
              </>
            )}
          </button>
        </WPanel>

        {/* Discount panel — works any time before delivered, even after acceptance */}
        <WeddingDiscountPanel wedding={wedding} onToast={onToast} />

        <WPanel title="Tips" sub="">
          <ul
            className="text-[11.5px] leading-[1.6]"
            style={{ color: '#A1A1AC', listStyle: 'none', padding: 0 }}
          >
            <li style={{ marginBottom: 8 }}>
              <span style={{ color: '#C9A84C' }}>•</span> Add a brief note that
              clarifies what's included.
            </li>
            <li style={{ marginBottom: 8 }}>
              <span style={{ color: '#C9A84C' }}>•</span> Sending a revised
              quotation overwrites the previous version.
            </li>
            <li>
              <span style={{ color: '#C9A84C' }}>•</span> Customer accepts in the
              mobile app — you'll see status update here.
            </li>
          </ul>
        </WPanel>
      </div>
    </div>
  );
}

function WeddingDiscountPanel({
  wedding,
  onToast,
}: {
  wedding: WeddingDocument;
  onToast: (m: string, t: 'success' | 'error') => void;
}) {
  const queryClient = useQueryClient();
  const total = wedding.quotation?.totalAmount ?? 0;
  const discount = (wedding.quotation as unknown as
    | { discount?: { amountPaise: number; reason: string; appliedAt?: unknown } }
    | undefined)?.discount;

  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  if (total <= 0) return null;
  const isLocked =
    wedding.status === 'delivered' || wedding.status === 'completed';

  async function apply() {
    const rupees = parseFloat(amount);
    if (isNaN(rupees) || rupees <= 0) {
      onToast('Enter a valid discount amount', 'error');
      return;
    }
    if (!reason.trim() || reason.trim().length < 2) {
      onToast('Reason is required for the audit log', 'error');
      return;
    }
    setBusy(true);
    try {
      const out = await callFn<{ newTotal: number }>('applyWeddingDiscount', {
        weddingId: wedding.id,
        amountPaise: Math.round(rupees * 100),
        reason: reason.trim(),
      });
      onToast(
        `Discount applied — new total ₹${(out.newTotal / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '')}`,
        'success',
      );
      setOpen(false);
      setAmount('');
      setReason('');
      queryClient.invalidateQueries({ queryKey: ['weddings'] });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <WPanel
      title="Discount"
      sub={
        discount
          ? `${formatRupees(discount.amountPaise)} off — "${discount.reason}"`
          : 'Apply a discount on the quotation total'
      }
    >
      {isLocked ? (
        <p className="text-[11.5px] italic" style={{ color: '#A1A1AC' }}>
          Wedding already delivered — discount no longer applicable.
        </p>
      ) : !open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-[12px] font-medium flex items-center gap-[6px]"
          style={{
            padding: '8px 14px',
            background: 'rgba(201,168,76,0.10)',
            border: '1px solid rgba(201,168,76,0.22)',
            borderRadius: 8,
            color: '#C9A84C',
          }}
        >
          {discount ? 'Update discount' : 'Apply discount'}
        </button>
      ) : (
        <div className="space-y-2">
          <div className="relative">
            <IndianRupee className="w-[14px] h-[14px] absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Discount amount in ₹"
              max={total / 100}
              className="w-full outline-none"
              style={{
                background: 'rgba(255,255,255,0.035)',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 8,
                padding: '8px 14px 8px 32px',
                fontSize: 12.5,
                color: '#F5F2EA',
              }}
            />
          </div>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (e.g. referral, off-season)"
            className="w-full outline-none"
            style={{
              background: 'rgba(255,255,255,0.035)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 8,
              padding: '8px 14px',
              fontSize: 12.5,
              color: '#F5F2EA',
            }}
          />
          <div className="flex gap-2">
            <button
              onClick={apply}
              disabled={busy}
              className="text-[12px] font-semibold disabled:opacity-50"
              style={{
                padding: '8px 14px',
                background: '#C9A84C',
                color: '#1a1408',
                border: 'none',
                borderRadius: 8,
              }}
            >
              {busy ? 'Applying…' : 'Apply'}
            </button>
            <button
              onClick={() => {
                setOpen(false);
                setAmount('');
                setReason('');
              }}
              className="text-[12px]"
              style={{
                padding: '8px 14px',
                background: 'transparent',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 8,
                color: '#A1A1AC',
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </WPanel>
  );
}

// ── Payments ───────────────────────────────────────────────

function PaymentsTab({
  wedding,
  installments,
  installmentsStatus,
  onRetryInstallments,
  onToast,
}: {
  wedding: WeddingDocument;
  installments: InstallmentDocument[];
  installmentsStatus: 'loading' | 'ready' | 'error';
  onRetryInstallments: () => void;
  onToast: (m: string, t: 'success' | 'error') => void;
}) {
  const [advanceRupees, setAdvanceRupees] = useState('');
  const [settingAdvance, setSettingAdvance] = useState(false);
  const [showInstForm, setShowInstForm] = useState(false);
  const [showRecord, setShowRecord] = useState(false);

  async function setAdvance() {
    const rupees = parseFloat(advanceRupees);
    if (isNaN(rupees) || rupees <= 0) {
      onToast('Enter a valid advance amount', 'error');
      return;
    }
    const paise = Math.round(rupees * 100);
    setSettingAdvance(true);
    try {
      await callFn('setAdvance', {
        weddingId: wedding.id,
        advanceAmount: paise,
      });
      onToast('Advance requested — customer notified', 'success');
      setAdvanceRupees('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setSettingAdvance(false);
    }
  }

  // Computed totals
  const payment = weddingPaymentSummary({
    totalPaise: wedding.quotation?.totalAmount ?? 0,
    advance: wedding.advance,
    installments,
  });
  const {
    totalPaise: total,
    advancePaise: advancePaid,
    installmentsPaise: installmentsPaid,
    receivedPaise: received,
    outstandingPaise: outstanding,
    receivedPercent: receivedPct,
  } = payment;

  if (installmentsStatus !== 'ready') {
    return (
      <div role={installmentsStatus === 'error' ? 'alert' : 'status'} className="panel p-4 text-sm text-[#C9A84C]">
        {installmentsStatus === 'loading'
          ? 'Loading part payments before calculating money received…'
          : 'Could not load part payments. Payment totals are temporarily hidden.'}
        {installmentsStatus === 'error' && (
          <button type="button" className="btn-subtle ml-3 px-3 py-1" onClick={onRetryInstallments}>Retry</button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-[14px]">
      {/* Big 3-number summary row */}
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
          <BigNum
            label="Contract value"
            value={total > 0 ? formatRupees(total) : 'No quote'}
            tone="#F5F2EA"
          />
          <BigNum
            label="Received"
            value={formatRupees(received)}
            tone="#65B998"
            sub={total > 0 ? `${receivedPct}% of contract` : undefined}
          />
          <BigNum
            label="Outstanding"
            value={formatRupees(outstanding)}
            tone="#C9A84C"
            sub={
              outstanding === 0 && total > 0
                ? 'All paid'
                : `${Math.max(0, 100 - receivedPct)}% remaining`
            }
          />
        </div>
        {total > 0 && (
          <div style={{ padding: '0 24px 20px' }}>
            <div
              className="h-[8px] rounded overflow-hidden flex"
              style={{ background: 'rgba(255,255,255,0.12)' }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${Math.min(100, (advancePaid / total) * 100)}%`,
                  background: '#65B998',
                }}
              />
              <div
                style={{
                  height: '100%',
                  width: `${Math.max(
                    0,
                    Math.min(
                      100 - Math.min(100, (advancePaid / total) * 100),
                      (installmentsPaid / total) * 100,
                    ),
                  )}%`,
                  background: '#65B998',
                  opacity: 0.7,
                }}
              />
              <div
                style={{
                  height: '100%',
                  width: `${Math.max(
                    0,
                    100 - Math.min(100, (received / total) * 100),
                  )}%`,
                  background: 'rgba(201,168,76,0.6)',
                }}
              />
            </div>
            <div
              className="flex justify-between text-[10px] mt-[8px]"
              style={{ color: '#A1A1AC' }}
            >
              <span style={{ color: '#65B998' }}>Advance · {formatRupees(advancePaid)}</span>
              <span style={{ color: '#65B998', opacity: 0.7 }}>
                Installments · {formatRupees(installmentsPaid)}
              </span>
              <span style={{ color: '#C9A84C' }}>
                Outstanding · {formatRupees(outstanding)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 2-column: Advance + Installments | Quick actions */}
      <div
        className="grid studio-workspace-grid"
        style={{
          gridTemplateColumns: 'minmax(0, 1fr) 340px',
          gap: 14,
          alignItems: 'start',
        }}
      >
        <div className="space-y-[14px]">
          {/* Advance */}
          <WPanel
            title="Advance"
            right={
              <span
                className="text-[10.5px] font-medium uppercase tracking-[0.5px]"
                style={{
                  padding: '3px 8px',
                  borderRadius: 999,
                  background:
                    wedding.advance.status === 'paid'
                      ? 'rgba(62,157,124,0.12)'
                      : wedding.advance.status === 'requested'
                        ? 'rgba(217,141,76,0.12)'
                        : 'rgba(255,255,255,0.05)',
                  color:
                    wedding.advance.status === 'paid'
                      ? '#65B998'
                      : wedding.advance.status === 'requested'
                        ? '#D89D5C'
                        : '#A1A1AC',
                }}
              >
                {humanize(wedding.advance?.status ?? 'not_requested')}
              </span>
            }
          >
            {wedding.advance.status === 'not_requested' &&
              (wedding.status !== 'quotation_accepted' ? (
                <p className="text-[11.5px] italic" style={{ color: '#A1A1AC' }}>
                  The quote must be accepted first — by the couple in the app, or by you with “Customer agreed”.
                </p>
              ) : (
                <div className="flex items-center gap-[10px]">
                  <div className="relative flex-1">
                    <IndianRupee
                      className="w-[14px] h-[14px] absolute left-[12px] top-1/2 -translate-y-1/2"
                      style={{ color: '#8A8A95' }}
                    />
                    <input
                      type="number"
                      min="1"
                      max={(wedding.quotation?.totalAmount ?? 0) / 100}
                      value={advanceRupees}
                      onChange={(e) => setAdvanceRupees(e.target.value)}
                      placeholder="Advance amount in ₹"
                      className="w-full outline-none tabular-nums"
                      style={{
                        background: 'rgba(255,255,255,0.035)',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: 8,
                        padding: '9px 14px 9px 32px',
                        fontSize: 12.5,
                        color: '#F5F2EA',
                      }}
                    />
                  </div>
                  <button
                    onClick={setAdvance}
                    disabled={settingAdvance}
                    className="text-[12px] font-semibold whitespace-nowrap disabled:opacity-50"
                    style={{
                      padding: '9px 16px',
                      background: '#C9A84C',
                      color: '#1a1408',
                      border: 'none',
                      borderRadius: 8,
                    }}
                  >
                    {settingAdvance ? 'Setting…' : 'Set advance'}
                  </button>
                </div>
              ))}

            {wedding.advance.status === 'requested' && (
              <div
                className="flex items-center gap-[10px]"
                style={{
                  padding: '12px 14px',
                  background: 'rgba(217,141,76,0.08)',
                  border: '1px solid rgba(217,141,76,0.20)',
                  borderRadius: 8,
                }}
              >
                <AlertCircle className="w-4 h-4" style={{ color: '#D89D5C' }} />
                <div className="flex-1">
                  <div
                    className="text-[12px] font-medium"
                    style={{ color: '#D89D5C' }}
                  >
                    Waiting for the advance (UPI or cash)
                  </div>
                  <div className="text-[10.5px] mt-[2px]" style={{ color: '#A1A1AC' }}>
                    {formatRupees(wedding.advance.amount)} due
                  </div>
                </div>
              </div>
            )}

            {wedding.advance.status === 'paid' && (
              <div
                className="flex items-center justify-between"
                style={{
                  padding: '14px 16px',
                  background: 'rgba(62,157,124,0.08)',
                  border: '1px solid rgba(62,157,124,0.20)',
                  borderRadius: 8,
                }}
              >
                <div className="flex items-center gap-[10px]">
                  <CheckCircle2 className="w-4 h-4" style={{ color: '#65B998' }} />
                  <div>
                    <div
                      className="text-[12.5px] font-semibold"
                      style={{ color: '#65B998' }}
                    >
                      {formatRupees(wedding.advance.paidAmount)} received
                    </div>
                    {wedding.advance.paidAt?.toDate && (
                      <div
                        className="text-[10.5px] mt-[2px]"
                        style={{ color: '#A1A1AC' }}
                      >
                        {formatDate(wedding.advance.paidAt.toDate())}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </WPanel>

          {/* Installments — only after advance paid */}
          {wedding.advance.status === 'paid' && (
            <WPanel
              title="Installments"
              sub={`${installments.filter((i) => i.status === 'paid').length} of ${installments.length} paid`}
              right={
                <button
                  onClick={() => setShowInstForm((v) => !v)}
                  className="text-[11px] font-medium flex items-center gap-[6px]"
                  style={{
                    padding: '6px 10px',
                    background: 'transparent',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 8,
                    color: '#A1A1AC',
                  }}
                >
                  <Plus className="w-[12px] h-[12px]" />
                  Add installment
                </button>
              }
            >
              {showInstForm && (
                <div style={{ marginBottom: 12 }}>
                  <AddInstallmentForm
                    weddingId={wedding.id}
                    nextNumber={installments.length + 1}
                    onDone={() => setShowInstForm(false)}
                    onToast={onToast}
                  />
                </div>
              )}

              {installments.length === 0 ? (
                <p className="text-[11.5px] italic" style={{ color: '#A1A1AC' }}>
                  No installments yet.
                </p>
              ) : (
                <div>
                  {installments.map((i, idx) => {
                    const tone =
                      i.status === 'paid'
                        ? { bg: 'rgba(62,157,124,0.12)', fg: '#65B998' }
                        : i.status === 'requested'
                          ? { bg: 'rgba(217,141,76,0.12)', fg: '#D89D5C' }
                          : { bg: 'rgba(255,255,255,0.05)', fg: '#A1A1AC' };
                    return (
                      <div
                        key={i.id}
                        className="grid items-center"
                        style={{
                          gridTemplateColumns: '28px minmax(0, 1fr) auto auto',
                          gap: 12,
                          padding: '12px 0',
                          borderTop:
                            idx > 0
                              ? '1px solid rgba(255,255,255,0.12)'
                              : 'none',
                        }}
                      >
                        <div
                          className="flex items-center justify-center font-mono tabular-nums"
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 999,
                            background:
                              i.status === 'paid'
                                ? 'rgba(62,157,124,0.18)'
                                : 'rgba(201,168,76,0.12)',
                            color: i.status === 'paid' ? '#65B998' : '#C9A84C',
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        >
                          {i.installmentNumber}
                        </div>
                        <div>
                          <div
                            className="text-[12.5px] font-medium"
                            style={{ color: '#F5F2EA' }}
                          >
                            Installment {i.installmentNumber}
                          </div>
                          {i.dueDate?.toDate && (
                            <div
                              className="text-[10.5px] mt-[2px]"
                              style={{ color: '#A1A1AC' }}
                            >
                              Due {formatDate(i.dueDate.toDate())}
                            </div>
                          )}
                        </div>
                        <div
                          className="font-mono tabular-nums text-[12.5px] font-semibold text-right"
                          style={{ color: '#F5F2EA' }}
                        >
                          {formatRupees(i.amount)}
                        </div>
                        <div className="text-right">
                          <span
                            className="text-[10px] font-semibold uppercase tracking-[0.4px]"
                            style={{
                              padding: '3px 8px',
                              borderRadius: 4,
                              background: tone.bg,
                              color: tone.fg,
                            }}
                          >
                            {i.status}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </WPanel>
          )}
        </div>

        {/* RIGHT side panel: quick actions + status flags */}
        <div className="space-y-[14px]" style={{ position: 'sticky', top: 0 }}>
          <WPanel title="Quick actions">
            <div className="flex flex-col gap-[6px]">
              <RecordCashButton onClick={() => setShowRecord(true)} />
              <p className="text-[11px]" style={{ color: '#A1A1AC' }}>
                Marks the couple’s app as paid immediately.
              </p>
              <a
                href={`/api/documents/receipts?parentType=wedding&parentId=${wedding.id}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between text-left"
                style={{
                  padding: '10px 12px',
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: 8,
                  fontSize: 11.5,
                  color: '#F5F2EA',
                  fontWeight: 500,
                }}
              >
                Download receipts (PDF)
                <span style={{ color: '#8A8A95', fontSize: 14 }}>›</span>
              </a>
            </div>
          </WPanel>

          <WPanel title="Status flags">
            <KvSide
              label="Quotation"
              value={humanize(wedding.quotation?.status ?? 'draft')}
              valueColor="#C9A84C"
            />
            <KvSide
              label="Advance"
              value={humanize(wedding.advance?.status ?? 'not_requested')}
              valueColor={
                wedding.advance?.status === 'paid' ? '#65B998' : '#C9A84C'
              }
            />
            <KvSide
              label="Installments paid"
              value={`${installmentCounts(installments).paid} / ${installmentCounts(installments).total}`}
              mono
            />
          </WPanel>
        </div>
      </div>
      {showRecord && (
        <RecordPaymentDialog
          parentType="wedding"
          parentId={wedding.id}
          advanceOpen={wedding.advance?.status !== 'paid'}
          advanceAmountPaise={wedding.advance?.amount ?? null}
          onClose={() => setShowRecord(false)}
          onRecorded={() => {
            /* snapshot listener on the wedding keeps this tab current */
          }}
        />
      )}
    </div>
  );
}

function BigNum({
  label,
  value,
  tone,
  sub,
}: {
  label: string;
  value: string;
  tone: string;
  sub?: string;
}) {
  return (
    <div>
      <div
        className="font-semibold uppercase tracking-[0.5px]"
        style={{ fontSize: 10.5, color: '#A1A1AC' }}
      >
        {label}
      </div>
      <div
        className="font-display tabular-nums tracking-[-0.5px]"
        style={{ fontSize: 30, fontWeight: 600, marginTop: 8, color: tone }}
      >
        {value}
      </div>
      {sub && (
        <div className="text-[11px] mt-[4px]" style={{ color: tone }}>
          {sub}
        </div>
      )}
    </div>
  );
}

function AddInstallmentForm({
  weddingId,
  nextNumber,
  onDone,
  onToast,
}: {
  weddingId: string;
  nextNumber: number;
  onDone: () => void;
  onToast: (m: string, t: 'success' | 'error') => void;
}) {
  const [amount, setAmount] = useState('');
  const [num, setNum] = useState(String(nextNumber));
  const [due, setDue] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit() {
    const rupees = parseFloat(amount);
    if (isNaN(rupees) || rupees <= 0) {
      onToast('Enter a valid amount', 'error');
      return;
    }
    setSaving(true);
    try {
      await callFn('createInstallment', {
        weddingId,
        amount: Math.round(rupees * 100),
        installmentNumber: parseInt(num, 10) || nextNumber,
        dueDate: due || undefined,
      });
      onToast('Installment requested', 'success');
      onDone();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-[#121214]/60 border border-[#2A2A3A]/60 rounded-lg p-4 mb-3 space-y-2">
      <div className="grid grid-cols-3 gap-2">
        <input
          type="number"
          min="1"
          value={num}
          onChange={(e) => setNum(e.target.value)}
          placeholder="#"
          className="bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
        />
        <input
          type="number"
          min="1"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Amount (₹)"
          className="col-span-2 bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
        />
      </div>
      <input
        type="date"
        value={due}
        onChange={(e) => setDue(e.target.value)}
        className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
      />
      <div className="flex gap-2">
        <button
          onClick={submit}
          disabled={saving}
          className="btn-gold py-1.5 px-4 text-xs flex-1 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Request'}
        </button>
        <button
          onClick={onDone}
          className="btn-ghost py-1.5 px-4 text-xs"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// TEAM ASSIGNMENT MODAL
// ═══════════════════════════════════════════════════════════════

interface TeamMember {
  uid: string;
  name: string;
  phone: string;
  role: string;
  capabilities?: string[];
  isActive?: boolean;
}

function includePreviouslyAssigned(
  available: TeamMember[],
  selectedIds: string[],
  selectedNames: string[],
  role: string,
): TeamMember[] {
  const visibleIds = new Set(available.map((member) => member.uid));
  return [
    ...available,
    ...selectedIds.flatMap((uid, index) => visibleIds.has(uid) ? [] : [{
      uid,
      name: selectedNames[index] || 'Previously assigned crew member',
      phone: '',
      role,
      isActive: false,
    }]),
  ];
}

function TeamAssignModal({
  weddingId,
  event,
  side,
  onClose,
  onSaved,
}: {
  weddingId: string;
  event: WeddingEventDocument;
  side: 'bride' | 'groom';
  onClose: () => void;
  onSaved: () => void;
}) {
  const current = side === 'bride' ? event.brideSide : event.groomSide;
  const crewQuery = useQuery<TeamMember[]>({
    queryKey: ['team-members'],
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      const response = await adminGet('/api/admin/crew');
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Could not load crew');
      return body.members ?? [];
    },
  });
  const activeCrew = (crewQuery.data ?? []).filter((member) => member.isActive !== false);
  const teamLeads = activeCrew.filter((member) => (member.role === 'team_lead' || member.capabilities?.includes('team_lead')));
  const photographers = includePreviouslyAssigned(
    activeCrew.filter((member) => (member.role === 'photographer' || member.capabilities?.includes('photographer'))),
    current.photographerIds ?? [], current.photographerNames ?? [], 'photographer',
  );
  const videographers = includePreviouslyAssigned(
    activeCrew.filter((member) => (member.role === 'videographer' || member.capabilities?.includes('videographer'))),
    current.videographerIds ?? [], current.videographerNames ?? [], 'videographer',
  );
  const [leadId, setLeadId] = useState<string>(current.teamLeadId ?? '');
  const [photoIds, setPhotoIds] = useState<string[]>(
    current.photographerIds ?? [],
  );
  const [videoIds, setVideoIds] = useState<string[]>(
    current.videographerIds ?? [],
  );
  const [saving, setSaving] = useState(false);
  const dialog = useDialog(() => { if (!saving) onClose(); });
  const [error, setError] = useState<string | null>(null);

  function togglePhoto(uid: string) {
    setPhotoIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid],
    );
  }
  function toggleVideo(uid: string) {
    setVideoIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid],
    );
  }

  async function save() {
    if (crewQuery.isLoading || crewQuery.isError) return;
    setError(null);
    setSaving(true);
    try {
      await callFn('assignTeam', {
        weddingId,
        eventId: event.id,
        side,
        teamLeadId: leadId || null,
        photographerIds: photoIds,
        videographerIds: videoIds,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/70 z-[60]"
        onClick={onClose}
      />
      <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
        <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="team-assign-title" className="bg-[#121214] border border-[#2A2A3A] rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto">
          <div className="flex items-center justify-between px-6 h-14 border-b border-[#2A2A3A] sticky top-0 bg-[#121214]">
            <div>
              <h3 id="team-assign-title" className="text-[#F5F2EA] font-semibold">
                Assign {side === 'bride' ? 'Bride' : 'Groom'} Side Team
              </h3>
              <p className="text-xs text-gray-500">
                {event.customLabel || EVENT_LABELS[event.eventType] || event.eventType} ·{' '}
                {event.eventDate?.toDate
                  ? formatDate(event.eventDate.toDate())
                  : ''}
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Close team assignment"
              className="p-2 rounded-lg hover:bg-white/10 text-gray-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-6 space-y-5">
            {crewQuery.isLoading && <p role="status" className="text-sm text-[#A1A1AC]">Loading available crew…</p>}
            {crewQuery.isError && (
              <div role="alert" className="rounded-lg border border-[#80574d] p-3 text-sm text-[#E38178]">
                Crew could not load. <button type="button" className="underline" onClick={() => crewQuery.refetch()}>Try again</button>
              </div>
            )}
            <div>
              <label className="text-xs text-gold uppercase tracking-wider mb-2 block flex items-center gap-1">
                <UsersIcon className="w-3 h-3" /> Team Lead
              </label>
              <select
                aria-label="Team lead"
                value={leadId}
                onChange={(e) => setLeadId(e.target.value)}
                disabled={crewQuery.isLoading || crewQuery.isError}
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2.5 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
              >
                <option value="">No team lead selected</option>
                {leadId && !teamLeads.some((member) => member.uid === leadId) && (
                  <option value={leadId}>{current.teamLeadName || 'Previously assigned lead'} (not in active crew)</option>
                )}
                {teamLeads.map((tl) => (
                  <option key={tl.uid} value={tl.uid}>
                    {tl.name} — {tl.phone}
                  </option>
                ))}
              </select>
              {!crewQuery.isLoading && !crewQuery.isError && teamLeads.length === 0 && (
                <p className="text-[11px] text-gray-500 mt-1">
                  No active team leads in Crew. <a href="/photographers" className="text-gold underline">Open team members</a> to add or activate one.
                </p>
              )}
              {!crewQuery.isLoading && !crewQuery.isError && teamLeads.length > 0 && (
                <p className="text-[11px] text-gray-500 mt-1">{teamLeads.length} active {teamLeads.length === 1 ? 'lead' : 'leads'} available from Crew.</p>
              )}
            </div>

            {!crewQuery.isLoading && !crewQuery.isError && (
              <>
                <MultiSelectList
                  label="Photographers"
                  items={photographers}
                  selected={photoIds}
                  onToggle={togglePhoto}
                />
                <MultiSelectList
                  label="Videographers"
                  items={videographers}
                  selected={videoIds}
                  onToggle={toggleVideo}
                />
              </>
            )}

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {error}
              </div>
            )}

            <div className="flex gap-3 pt-2 sticky bottom-0 bg-[#121214]">
              <button
                onClick={onClose}
                className="flex-1 py-2.5 rounded-lg text-sm font-medium text-gray-400 hover:text-[#F5F2EA] hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                onClick={save}
                disabled={saving || crewQuery.isLoading || crewQuery.isError}
                className="btn-gold flex-1 flex items-center justify-center gap-2 text-sm disabled:opacity-50"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Team
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function MultiSelectList({
  label,
  items,
  selected,
  onToggle,
}: {
  label: string;
  items: TeamMember[];
  selected: string[];
  onToggle: (uid: string) => void;
}) {
  const [q, setQ] = useState('');
  const filtered = items.filter((i) =>
    `${i.name} ${i.phone}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-xs text-gold uppercase tracking-wider">
          {label}
        </label>
        <span className="text-[11px] text-gray-500">
          {selected.length} selected
        </span>
      </div>
      <input
        type="text"
        placeholder={`Search ${label.toLowerCase()}…`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        disabled={items.length === 0}
        className="w-full mb-2 bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
      />
      <div className="max-h-48 overflow-y-auto border border-[#2A2A3A] rounded-lg">
        {filtered.length === 0 ? (
          <div className="text-xs text-gray-500 px-3 py-3">
            {items.length === 0 ? (
              <><p>No active {label.toLowerCase()} in Crew.</p><a href="/photographers" className="text-gold underline mt-1 inline-block">Open team members</a></>
            ) : <p>No matches for this search.</p>}
          </div>
        ) : (
          filtered.map((m) => {
            const on = selected.includes(m.uid);
            return (
              <button
                key={m.uid}
                onClick={() => onToggle(m.uid)}
                className={cn(
                  'w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-[#1A1A26]',
                  on && 'bg-gold/10',
                )}
              >
                <div
                  className={cn(
                    'w-4 h-4 rounded border flex items-center justify-center',
                    on ? 'bg-gold border-gold' : 'border-[#3A3A4A]',
                  )}
                >
                  {on && <CheckCircle2 className="w-3 h-3 text-navy" />}
                </div>
                <div className="flex-1">
                  <p className="text-sm text-[#F5F2EA]">{m.name}</p>
                  <p className="text-[11px] text-gray-500">{m.isActive === false ? 'Unavailable in Crew · tap to remove' : m.phone}</p>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

// ─── UI primitives ────────────────────────────────────────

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

function Row({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="text-sm text-gray-400 w-28 shrink-0">{label}</span>
      <span className="text-sm text-[#F5F2EA] flex-1">{value || '—'}</span>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// WEDDING CHAT
// ═══════════════════════════════════════════════════════════════

interface ChatMessage {
  id: string;
  senderId: string;
  senderRole: 'admin' | 'customer';
  senderName: string;
  text: string;
  sentAt: { toDate?: () => Date } | null;
}

function WeddingChatTab({ wedding }: { wedding: WeddingDocument }) {
  const adminUid = useAdminAuthUid();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  useEffect(() => {
    setLoadError(false);
    const q = query(
      collection(clientDb, 'weddings', wedding.id, 'messages'),
      orderBy('sentAt', 'asc'),
    );
    const unsub = onSnapshot(q, (snap) => {
      setMessages(
        snap.docs.map((d) => ({ id: d.id, ...d.data() } as ChatMessage)),
      );
      setTimeout(
        () => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }),
        80,
      );
    }, () => setLoadError(true));
    return () => unsub();
  }, [wedding.id, loadAttempt]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    if (!adminUid) {
      setError('Not signed in');
      return;
    }
    setError(null);
    const msg = text.trim();
    setSending(true);
    try {
      await callFn('sendStudioMessage', {
        parentType: 'wedding',
        parentId: wedding.id,
        text: msg,
      });
      setText(current => current.trim() === msg ? '' : current);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send');
    } finally {
      setSending(false);
    }
  }

  // Group messages by date for cleaner reading
  type Group = { d: string; items: ChatMessage[] };
  const groups: Group[] = [];
  for (const m of messages) {
    const d = m.sentAt?.toDate?.();
    const key = d
      ? d.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : 'Pending';
    let g = groups.find((x) => x.d === key);
    if (!g) {
      g = { d: key, items: [] };
      groups.push(g);
    }
    g.items.push(m);
  }

  return (
    <div
      className="grid studio-workspace-grid"
      style={{
        gridTemplateColumns: 'minmax(0, 1fr) 320px',
        gap: 14,
        alignItems: 'start',
      }}
    >
      {loadError && <div role="alert" className="p-3 text-sm text-red-300">Could not load messages. <button type="button" className="underline" onClick={() => setLoadAttempt(value => value + 1)}>Try again</button></div>}
      {/* LEFT — chat panel */}
      <div
        className="flex flex-col"
        style={{
          background: '#121214',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 12,
          overflow: 'hidden',
          height: 600,
        }}
      >
        <div
          className="flex items-center justify-between shrink-0"
          style={{
            padding: '14px 18px',
            borderBottom: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <div>
            <div
              className="font-semibold"
              style={{ fontSize: 13, color: '#F5F2EA' }}
            >
              Activity & messages
            </div>
            <div
              className="text-[11px] mt-[2px]"
              style={{ color: '#A1A1AC' }}
            >
              {messages.length} {messages.length === 1 ? 'message' : 'messages'}
              {' · '}
              notifies the couple on their phone
            </div>
          </div>
          <span
            className="text-[10px] uppercase tracking-[0.5px] font-semibold"
            style={{
              padding: '3px 8px',
              borderRadius: 999,
              background: 'rgba(62,157,124,0.10)',
              color: '#65B998',
            }}
          >
            <span
              style={{
                display: 'inline-block',
                width: 5,
                height: 5,
                borderRadius: 999,
                background: '#65B998',
                marginRight: 6,
              }}
            />
            Live
          </span>
        </div>

        <div
          className="flex-1 overflow-y-auto"
          style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: 18 }}
        >
          {messages.length === 0 ? (
            <div className="text-center" style={{ marginTop: 80 }}>
              <div
                className="inline-flex items-center justify-center"
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 999,
                  background: 'rgba(201,168,76,0.10)',
                  marginBottom: 14,
                }}
              >
                <MessageSquare className="w-[20px] h-[20px]" style={{ color: '#C9A84C' }} />
              </div>
              <div
                className="text-[13px] font-medium"
                style={{ color: '#F5F2EA' }}
              >
                No messages yet
              </div>
              <p
                className="text-[11.5px] mt-[6px]"
                style={{ color: '#A1A1AC' }}
              >
                Reach out to {wedding.brideName} &{' '}
                {wedding.groomName} here.
              </p>
            </div>
          ) : (
            groups.map((g, gi) => (
              <div key={gi}>
                <div
                  className="text-[10px] font-semibold uppercase tracking-[0.5px] text-center"
                  style={{ color: '#8A8A95', marginBottom: 12 }}
                >
                  {g.d}
                </div>
                <div className="flex flex-col gap-[8px]">
                  {g.items.map((m) => {
                    const isAdmin = m.senderRole === 'admin';
                    const time = m.sentAt?.toDate?.();
                    return (
                      <div
                        key={m.id}
                        className={cn(
                          'flex',
                          isAdmin ? 'justify-end' : 'justify-start',
                        )}
                      >
                        <div
                          style={{
                            maxWidth: '78%',
                            padding: '10px 14px',
                            borderRadius: 14,
                            background: isAdmin
                              ? 'rgba(201,168,76,0.12)'
                              : 'rgba(255,255,255,0.05)',
                            border: `1px solid ${
                              isAdmin
                                ? 'rgba(201,168,76,0.20)'
                                : 'rgba(255,255,255,0.12)'
                            }`,
                            borderBottomRightRadius: isAdmin ? 4 : 14,
                            borderBottomLeftRadius: isAdmin ? 14 : 4,
                          }}
                        >
                          <div
                            className="text-[10px] font-semibold uppercase tracking-[0.4px]"
                            style={{
                              color: isAdmin ? '#C9A84C' : '#A1A1AC',
                              marginBottom: 4,
                            }}
                          >
                            {m.senderName}
                          </div>
                          <p
                            className="text-[12.5px] whitespace-pre-wrap leading-[1.5]"
                            style={{ color: '#F5F2EA' }}
                          >
                            {m.text}
                          </p>
                          {time && (
                            <div
                              className="font-mono tabular-nums"
                              style={{
                                fontSize: 9.5,
                                color: '#8A8A95',
                                marginTop: 6,
                                textAlign: 'right',
                              }}
                            >
                              {time.toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: false,
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div
            className="text-[11px] shrink-0"
            style={{
              padding: '8px 18px',
              color: '#E38178',
              background: 'rgba(201,90,79,0.10)',
              borderTop: '1px solid rgba(201,90,79,0.20)',
            }}
          >
            {error}
          </div>
        )}

        <form
          onSubmit={send}
          className="flex gap-[8px] shrink-0"
          style={{
            padding: 14,
            borderTop: '1px solid rgba(255,255,255,0.12)',
            background: '#121214',
          }}
        >
          <input
            type="text"
            maxLength={2000}
          value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Message ${wedding.brideName} & ${wedding.groomName}…`}
            className="flex-1 outline-none"
            style={{
              background: 'rgba(255,255,255,0.035)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 10,
              padding: '10px 14px',
              fontSize: 13,
              color: '#F5F2EA',
            }}
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="shrink-0 disabled:opacity-40 transition-colors"
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: text.trim() ? '#C9A84C' : 'rgba(201,168,76,0.20)',
              color: text.trim() ? '#FFFFFF' : '#C9A84C',
              border: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label="Send"
          >
            {sending ? (
              <Loader2 className="w-[14px] h-[14px] animate-spin" />
            ) : (
              <SendHorizonal className="w-[14px] h-[14px]" />
            )}
          </button>
        </form>
      </div>

      {/* RIGHT — context info + canned replies */}
      <div className="space-y-[14px]" style={{ position: 'sticky', top: 0 }}>
        <WPanel title="Conversation" sub="Live · admin ⇄ couple">
          <KvSide label="Customer" value={wedding.customerName ?? '—'} />
          <KvSide
            label="Phone"
            value={wedding.customerPhone}
            mono
          />
          <KvSide
            label="Total messages"
            value={String(messages.length)}
            mono
          />
        </WPanel>

        <WPanel title="Quick replies" sub="Click to insert">
          <div className="flex flex-col gap-[6px]">
            {[
              "Hi! Just checking in — let us know if you have any questions.",
              "We'll have an update for you by end of day.",
              "Thanks! We'll review and get back to you shortly.",
              "Could you confirm the timeline for us?",
            ].map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => setText((prev) => (prev ? prev + ' ' + label : label))}
                className="text-left"
                style={{
                  padding: '10px 12px',
                  background: 'rgba(255,255,255,0.02)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: 8,
                  fontSize: 11.5,
                  color: '#A1A1AC',
                  lineHeight: 1.5,
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </WPanel>
      </div>
    </div>
  );
}
