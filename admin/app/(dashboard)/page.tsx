'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { adminGet } from '@/lib/admin-fetch';
import { Plus } from 'lucide-react';
import {
  BarChart,
  Bar,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import Link from 'next/link';
import AdminTopbar from '@/components/ui/AdminTopbar';
import ChangeRequestInbox from '@/components/ChangeRequestInbox';
import { Panel, PanelHeader } from '@/components/ui/AdminPanel';
import { buildArLedger, groupInstallments, toDate, type LooseInstallment, type LooseJob } from '@/lib/finance-analytics';
import type {
  BookingStatus,
  PaymentStatus,
  ServiceType,
  WeddingDocument,
  WeddingStatus,
} from '@/types';

interface DashboardBooking {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  serviceType: ServiceType;
  eventDate: { toDate: () => Date } | null;
  status: BookingStatus;
  assignedPhotographerName: string | null;
  assignedPhotographerId: string | null;
  price: number | null;
  paymentStatus: PaymentStatus;
  quotation?: { totalAmount?: number | null } | null;
  advance?: {
    status?: string | null;
    paidAmount?: number | null;
    amount?: number | null;
    paidAt?: { toDate: () => Date } | null;
  } | null;
  eventLocation: string | null;
  createdAt: { toDate: () => Date } | null;
  updatedAt: { toDate: () => Date } | null;
}

interface DashEvent {
  id: string;
  weddingId: string;
  customLabel?: string | null;
  eventType?: string;
  location?: string | null;
  status?: string;
  startTime?: string | null;
  eventDate?: { toDate: () => Date } | null;
  brideName?: string | null;
  groomName?: string | null;
  brideSide?: {
    teamLeadId?: string | null;
    photographerIds?: string[];
    videographerIds?: string[];
  };
  groomSide?: {
    teamLeadId?: string | null;
    photographerIds?: string[];
    videographerIds?: string[];
  };
}

function formatINRShort(paise: number): string {
  const rupees = paise / 100;
  if (rupees >= 1_00_000) return `₹${(rupees / 1_00_000).toFixed(1)}L`;
  if (rupees >= 1_000) return `₹${(rupees / 1_000).toFixed(1)}K`;
  return `₹${rupees.toFixed(0)}`;
}

function formatINR(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

function timeAgo(d: Date): string {
  const ms = Date.now() - d.getTime();
  if (ms < 60_000) return 'now';
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function startOfMonth(d = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

// crew avatar palette mirrors design's per-event stack tint cycle
const CREW_COLORS = ['#7A6428', '#3E9D7C', '#C95A4F', '#5A8AC9', '#9C7BC4', '#D89D5C'];
function CrewAvatars({ count }: { count: number }) {
  if (count <= 0) return null;
  const dots = Math.min(count, 5);
  return (
    <div className="flex">
      {Array.from({ length: dots }).map((_, i) => (
        <div
          key={i}
          className="w-[18px] h-[18px] rounded-full"
          style={{
            background: CREW_COLORS[i % CREW_COLORS.length],
            border: '1.5px solid #121214',
            marginLeft: i ? -5 : 0,
          }}
        />
      ))}
    </div>
  );
}

function StatTile({
  label,
  value,
  delta,
  deltaPositive = true,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  delta?: string;
  deltaPositive?: boolean;
  sub?: string;
}) {
  return (
    <div
      className="p-[18px]"
      style={{
        background: '#121214',
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: 12,
      }}
    >
      <div className="flex items-baseline justify-between">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.5px] text-[#8A8A95]">
          {label}
        </span>
        {delta && (
          <span
            className={
              deltaPositive
                ? 'text-[10px] font-semibold tabular-nums px-[6px] py-[2px] rounded text-[#3E9D7C] bg-[rgba(62,157,124,0.10)]'
                : 'text-[10px] font-semibold tabular-nums px-[6px] py-[2px] rounded text-[#C95A4F] bg-[rgba(201,90,79,0.10)]'
            }
          >
            {deltaPositive ? '↑' : '↓'} {delta}
          </span>
        )}
      </div>
      <div
        className="font-display tabular-nums text-[26px] font-semibold tracking-[-0.5px] text-[#F5F2EA]"
        style={{ marginTop: 10 }}
      >
        {value}
      </div>
      {sub && (
        <div className="text-[10.5px] text-[#8A8A95]" style={{ marginTop: 4 }}>
          {sub}
        </div>
      )}
    </div>
  );
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { value: number }[] }) {
  if (active && payload && payload.length) {
    return (
      <div
        className="px-[10px] py-[6px] rounded-lg text-[11px] font-medium tabular-nums text-[#F5F2EA]"
        style={{ background: '#17171B', border: '1px solid rgba(201,168,76,0.4)' }}
      >
        {formatINR(payload[0].value * 100)}
      </div>
    );
  }
  return null;
}

function when(value: unknown, fallback?: Date): Date {
  return toDate(value) ?? fallback ?? new Date(0);
}

export default function DashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard-snapshot', 'v2'],
    queryFn: async () => {
      const res = await adminGet('/api/admin/dashboard-snapshot');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ||
            `Failed to load dashboard (${res.status})`,
        );
      }
      return (await res.json()) as {
        bookings: DashboardBooking[];
        weddings: WeddingDocument[];
        installments: LooseInstallment[];
        events: DashEvent[];
      };
    },
    refetchInterval: 60_000,
  });

  const bookings = data?.bookings ?? [];
  const weddings = data?.weddings ?? [];
  const installments = data?.installments ?? [];
  const dashEvents = data?.events ?? [];

  const [scheduleRange, setScheduleRange] = useState<'today' | 'week' | 'month'>(
    'today',
  );

  const loading = isLoading;
  const now = new Date();
  const monthStart = startOfMonth(now);

  // Derived stats
  // "Active weddings" = anything still in flight (everything except delivered/completed).
  // Includes: inquiry · quotation_sent · quotation_accepted · advance_pending · active.
  // We were previously filtering only `status === 'active'` which missed every
  // wedding still in the funnel — they'd silently show as 0 on the dashboard.
  const inFlightWeddings = weddings.filter(
    (w) => w.status !== 'delivered' && w.status !== 'completed',
  ).length;
  const activeWeddings = weddings.filter((w) => w.status === 'active').length;
  const newInquiries = weddings.filter((w) => w.status === 'inquiry').length;
  const pendingQuotations = weddings.filter((w) => w.status === 'quotation_sent').length;
  const totalBookingsThisMonth = bookings.filter(
    (b) => when(b.createdAt) >= monthStart,
  ).length;
  const confirmedThisMonth = bookings.filter(
    (b) => b.status === 'confirmed' && when(b.createdAt) >= monthStart,
  ).length;
  const pendingThisMonth = bookings.filter(
    (b) => b.status === 'pending' && when(b.createdAt) >= monthStart,
  ).length;

  const bookingRevThisMonth = bookings
    .filter((b) => when(b.updatedAt) >= monthStart)
    .reduce((s, b) => {
      const paid =
        b.advance?.status === 'paid' ? (b.advance.paidAmount ?? 0) : 0;
      // Balance fully paid: treat remaining contract as collected this month
      // only when paymentStatus is paid (legacy single-balance flow).
      const balance =
        b.paymentStatus === 'paid'
          ? Math.max(0, (b.price ?? b.quotation?.totalAmount ?? 0) - paid)
          : 0;
      return s + paid + balance;
    }, 0);
  const weddingRevThisMonth = weddings
    .filter(
      (w) =>
        w.advance?.status === 'paid' && when(w.advance?.paidAt) >= monthStart,
    )
    .reduce((s, w) => s + (w.advance.paidAmount ?? 0), 0);
  const totalRevThisMonth = bookingRevThisMonth + weddingRevThisMonth;

  const advancePending = weddings.filter((w) => w.status === 'advance_pending');

  const outstandingAmount = buildArLedger(
    [
      ...bookings.map(
        (b) =>
          ({
            ...b,
            kind: 'booking' as const,
          }) as LooseJob,
      ),
      ...weddings.map(
        (w) =>
          ({
            ...w,
            kind: 'wedding' as const,
            customerName: w.customerName ?? w.brideName ?? w.groomName,
          }) as LooseJob,
      ),
    ],
    groupInstallments(installments),
  ).reduce((s, r) => s + r.outstandingPaise, 0);

  const assignedSet = new Set<string>();
  bookings.forEach((b) => {
    if (b.assignedPhotographerId) assignedSet.add(b.assignedPhotographerId);
  });
  const crewActive = assignedSet.size;
  const crewUtil = Math.min(100, Math.round((crewActive / Math.max(1, crewActive + 5)) * 100));

  // Pipeline (5-stage funnel matching design)
  const pipeline = [
    { l: 'Inquiry', v: newInquiries, c: '#5A8AC9' },
    { l: 'Quoted', v: pendingQuotations, c: '#9C7BC4' },
    {
      l: 'Negotiating',
      v: weddings.filter((w) => w.status === 'quotation_accepted').length,
      c: '#C9A84C',
    },
    { l: 'Confirmed', v: activeWeddings, c: '#3E9D7C' },
    {
      l: 'Delivered',
      v: weddings.filter((w) => w.status === 'delivered' || w.status === 'completed').length,
      c: '#5a5a62',
    },
  ];
  const pipelineMax = Math.max(1, ...pipeline.map((p) => p.v));

  // Schedule: Today / next 7 days / this calendar month
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let rangeStart = startOfToday;
  let rangeEnd = new Date(startOfToday);
  if (scheduleRange === 'week') {
    rangeEnd.setDate(rangeEnd.getDate() + 7);
  } else if (scheduleRange === 'month') {
    rangeStart = new Date(now.getFullYear(), now.getMonth(), 1);
    rangeEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  } else {
    rangeEnd.setDate(rangeEnd.getDate() + 1);
  }

  type ScheduleItem = {
    id: string;
    href: string;
    title: string;
    loc: string;
    live: boolean;
    crew: number;
    when: Date;
  };

  function rosterCount(ev: DashEvent): number {
    const ids = [
      ev.brideSide?.teamLeadId,
      ev.groomSide?.teamLeadId,
      ...(ev.brideSide?.photographerIds ?? []),
      ...(ev.brideSide?.videographerIds ?? []),
      ...(ev.groomSide?.photographerIds ?? []),
      ...(ev.groomSide?.videographerIds ?? []),
    ].filter(Boolean);
    return new Set(ids).size;
  }

  const scheduleItems: ScheduleItem[] = [];
  bookings.forEach((b) => {
    const d = toDate(b.eventDate);
    if (!d || d < rangeStart || d >= rangeEnd) return;
    scheduleItems.push({
      id: `b-${b.id}`,
      href: `/bookings?open=${b.id}`,
      title: `${b.serviceType} · ${b.customerName ?? '—'}`,
      loc: b.eventLocation ?? '—',
      live: b.status === 'in_progress',
      crew: b.assignedPhotographerId ? 1 : 0,
      when: d,
    });
  });
  dashEvents.forEach((ev) => {
    const d = toDate(ev.eventDate);
    if (!d || d < rangeStart || d >= rangeEnd) return;
    const couple =
      ev.brideName && ev.groomName
        ? `${ev.brideName} & ${ev.groomName}`
        : 'Wedding';
    const label = ev.customLabel || ev.eventType || 'Event';
    const when = new Date(d);
    if (ev.startTime && /^\d{2}:\d{2}$/.test(ev.startTime)) {
      const [hh, mm] = ev.startTime.split(':').map(Number);
      when.setHours(hh, mm, 0, 0);
    }
    scheduleItems.push({
      id: `e-${ev.weddingId}-${ev.id}`,
      href: `/weddings?open=${ev.weddingId}`,
      title: `${label} · ${couple}`,
      loc: ev.location ?? '—',
      live: ev.status === 'in_progress',
      crew: rosterCount(ev),
      when,
    });
  });
  scheduleItems.sort((a, b) => a.when.getTime() - b.when.getTime());

  type ScheduleRow = {
    hh: string;
    items: ScheduleItem[];
  };
  const scheduleHours: ScheduleRow[] = [];
  if (scheduleRange === 'today') {
    scheduleItems.forEach((item) => {
      const hh = `${String(item.when.getHours()).padStart(2, '0')}:00`;
      let row = scheduleHours.find((r) => r.hh === hh);
      if (!row) {
        row = { hh, items: [] };
        scheduleHours.push(row);
      }
      row.items.push(item);
    });
    if (scheduleHours.length === 0) {
      [9, 12, 15, 18].forEach((h) => {
        scheduleHours.push({
          hh: `${String(h).padStart(2, '0')}:00`,
          items: [],
        });
      });
    }
  } else {
    const byDay = new Map<string, ScheduleItem[]>();
    scheduleItems.forEach((item) => {
      const key = item.when.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
      const list = byDay.get(key) ?? [];
      list.push(item);
      byDay.set(key, list);
    });
    byDay.forEach((items, label) => {
      scheduleHours.push({ hh: label, items });
    });
  }

  const scheduleTitle =
    scheduleRange === 'today'
      ? "Today's schedule"
      : scheduleRange === 'week'
        ? "This week's schedule"
        : "This month's schedule";

  // Alerts panel
  type Alert = {
    id: string;
    tone: 'red' | 'warn';
    title: string;
    detail: string;
    ago: string;
    href: string;
  };
  const alerts: Alert[] = [];
  bookings
    .filter((b) => b.paymentStatus === 'requested' && (b.price ?? 0) > 0)
    .slice(0, 3)
    .forEach((b) => {
      alerts.push({
        id: `pay-${b.id}`,
        tone: 'red',
        title: 'Payment overdue',
        detail: `${b.customerName} · ${formatINR(b.price ?? 0)}`,
        ago: timeAgo(when(b.updatedAt, new Date())),
        href: `/bookings?open=${b.id}`,
      });
    });
  bookings
    .filter((b) => b.status === 'pending')
    .slice(0, 2)
    .forEach((b) => {
      alerts.push({
        id: `request-${b.id}`,
        tone: 'red',
        title: 'New booking request — needs review',
        detail: `${b.customerName} · ${b.serviceType}${
          b.price ? ` · ${formatINR(b.price)}` : ''
        }`,
        ago: timeAgo(when(b.createdAt, new Date())),
        href: `/bookings?open=${b.id}`,
      });
    });
  weddings
    .filter((w) => w.status === 'inquiry')
    .slice(0, 3)
    .forEach((w) => {
      alerts.push({
        id: `inq-${w.id}`,
        tone: 'warn',
        title: 'Awaiting quotation',
        detail: `${w.brideName} & ${w.groomName}`,
        ago: timeAgo(when(w.updatedAt, new Date())),
        href: `/weddings?open=${w.id}`,
      });
    });
  alerts.splice(5);

  // Revenue chart — 14 fortnightly buckets (matches design's "last 14 weeks" feel)
  const buckets: { name: string; revenue: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const end = new Date(now);
    end.setDate(end.getDate() - i * 7);
    const start = new Date(end);
    start.setDate(start.getDate() - 7);
    const bookingRev = bookings
      .filter((b) => {
        if (b.paymentStatus !== 'paid' || !b.updatedAt) return false;
        const u = when(b.updatedAt);
        return u >= start && u < end;
      })
      .reduce((s, b) => s + (b.price ?? 0), 0);
    const weddingRev = weddings
      .filter((w) => {
        const p = toDate(w.advance?.paidAt);
        return p && p >= start && p < end;
      })
      .reduce((s, w) => s + (w.advance.paidAmount ?? 0), 0);
    buckets.push({
      name: end.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
      revenue: (bookingRev + weddingRev) / 100,
    });
  }

  const dateSub = now.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="flex flex-col h-full">
      <AdminTopbar
        title="Dashboard"
        sub={`${dateSub} · Studio overview`}
        actions={
          <Link
            href="/bookings"
            className="flex items-center gap-[6px] px-[14px] py-[8px] rounded-[8px] font-display text-[12px] font-semibold"
            style={{ background: '#C9A84C', color: '#1a1408' }}
          >
            <Plus className="w-[12px] h-[12px]" strokeWidth={2.5} />
            New booking
          </Link>
        }
      />

      <div className="flex-1 overflow-auto" style={{ padding: 22 }}>
        {loading ? (
          <DashboardSkeleton />
        ) : (
          <>
            <div className="mb-[14px]">
              <ChangeRequestInbox />
            </div>

            {/* Stats row — 4 columns matching design */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-[14px]">
              <StatTile
                label="Active weddings"
                value={inFlightWeddings}
                delta={newInquiries > 0 ? `${newInquiries} new` : undefined}
                sub={
                  inFlightWeddings === 0
                    ? 'No weddings yet'
                    : `${activeWeddings} live · ${pendingQuotations} quoted · ${advancePending.length} due`
                }
              />
              <StatTile
                label="Bookings this month"
                value={totalBookingsThisMonth}
                delta={
                  totalBookingsThisMonth > 0
                    ? `${Math.round(
                        (confirmedThisMonth / Math.max(1, totalBookingsThisMonth)) * 100,
                      )}%`
                    : undefined
                }
                sub={`${confirmedThisMonth} confirmed, ${pendingThisMonth} pending`}
              />
              <StatTile
                label={`Revenue · ${now.toLocaleString('en-US', { month: 'short' })}`}
                value={formatINRShort(totalRevThisMonth)}
                sub={`${formatINRShort(outstandingAmount)} outstanding`}
              />
              <StatTile
                label="Crew utilization"
                value={`${crewUtil}%`}
                sub={`${crewActive} crew assigned`}
              />
            </div>

            {/* Schedule + Alerts (1.6fr / 1fr per design) */}
            <div
              className="grid gap-[14px]"
              style={{ marginTop: 14, gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)' }}
            >
              <Panel>
                <PanelHeader
                  title={scheduleTitle}
                  sub={`${scheduleItems.length} ${scheduleItems.length === 1 ? 'event' : 'events'} · ${
                    scheduleItems.filter((b) => b.crew > 0).length
                  } with crew`}
                  right={
                    <div className="flex gap-[4px]">
                      {(['today', 'week', 'month'] as const).map((key) => {
                        const label =
                          key === 'today' ? 'Today' : key === 'week' ? 'Week' : 'Month';
                        const active = scheduleRange === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setScheduleRange(key)}
                            className="text-[11px] font-medium px-[10px] py-[5px] rounded-[6px]"
                            style={{
                              background: active
                                ? 'rgba(201,168,76,0.10)'
                                : 'transparent',
                              color: active ? '#C9A84C' : '#8A8A95',
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  }
                />
                <div style={{ padding: '12px 18px 18px' }}>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns:
                        scheduleRange === 'today' ? '50px 1fr' : '92px 1fr',
                      columnGap: 12,
                    }}
                  >
                    {scheduleHours.map((row, i) => (
                      <React.Fragment key={i}>
                        <div
                          className="font-display tabular-nums text-right pt-[4px]"
                          style={{ fontSize: 10.5, color: '#8A8A95', fontWeight: 500 }}
                        >
                          {row.hh}
                        </div>
                        <div
                          style={{
                            borderLeft: '1px solid rgba(255,255,255,0.06)',
                            paddingLeft: 12,
                            paddingBottom: row.items.length ? 8 : 14,
                            minHeight: 26,
                          }}
                        >
                          {row.items.map((e) => (
                            <Link
                              key={e.id}
                              href={e.href}
                              className="flex items-center gap-[12px] mb-[4px] transition-colors"
                              style={{
                                padding: '8px 10px',
                                borderRadius: 8,
                                background: e.live
                                  ? 'rgba(201,168,76,0.08)'
                                  : 'rgba(255,255,255,0.025)',
                                border: e.live
                                  ? '1px solid rgba(201,168,76,0.2)'
                                  : '1px solid rgba(255,255,255,0.06)',
                              }}
                            >
                              {e.live && (
                                <span
                                  className="w-[5px] h-[5px] rounded-full"
                                  style={{
                                    background: '#3E9D7C',
                                    boxShadow: '0 0 6px rgba(62,157,124,0.6)',
                                  }}
                                />
                              )}
                              <div className="flex-1 min-w-0">
                                <div
                                  className="text-[12px] font-medium truncate"
                                  style={{ color: '#F5F2EA' }}
                                >
                                  {e.title}
                                </div>
                                <div
                                  className="text-[10.5px] truncate"
                                  style={{ color: '#8A8A95', marginTop: 2 }}
                                >
                                  {e.loc}
                                </div>
                              </div>
                              <CrewAvatars count={e.crew} />
                            </Link>
                          ))}
                        </div>
                      </React.Fragment>
                    ))}
                  </div>
                  {scheduleItems.length === 0 && scheduleRange !== 'today' ? (
                    <p className="text-[12px] text-[#8A8A95] text-center py-6">
                      Nothing scheduled in this range.
                    </p>
                  ) : null}
                </div>
              </Panel>

              <Panel>
                <PanelHeader
                  title="Needs attention"
                  sub={`${alerts.length} ${alerts.length === 1 ? 'item' : 'items'}`}
                />
                {alerts.length === 0 ? (
                  <div className="px-[18px] py-[40px] text-center text-[12px] text-[#8A8A95]">
                    All clear.
                  </div>
                ) : (
                  alerts.map((a, i) => (
                    <Link
                      key={a.id}
                      href={a.href}
                      className="flex items-start gap-[12px]"
                      style={{
                        padding: '12px 18px',
                        borderBottom:
                          i < alerts.length - 1 ? '1px solid rgba(255,255,255,0.06)' : 'none',
                      }}
                    >
                      <span
                        className="rounded-full"
                        style={{
                          width: 6,
                          height: 6,
                          marginTop: 6,
                          background: a.tone === 'red' ? '#C95A4F' : '#C9A84C',
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <div
                          className="text-[12px] font-medium truncate"
                          style={{ color: '#F5F2EA' }}
                        >
                          {a.title}
                        </div>
                        <div
                          className="text-[10.5px] truncate"
                          style={{ color: '#8A8A95', marginTop: 2 }}
                        >
                          {a.detail}
                        </div>
                      </div>
                      <div className="text-[10px] shrink-0" style={{ color: '#55555F' }}>
                        {a.ago}
                      </div>
                    </Link>
                  ))
                )}
              </Panel>
            </div>

            {/* Pipeline + Revenue trail (1.4fr / 1fr) */}
            <div
              className="grid gap-[14px]"
              style={{ marginTop: 14, gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)' }}
            >
              <Panel>
                <PanelHeader title="Booking pipeline" />
                <div
                  style={{
                    padding: '14px 18px',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(5, 1fr)',
                    gap: 8,
                  }}
                >
                  {pipeline.map((p) => (
                    <div key={p.l}>
                      <div
                        className="text-[10.5px] font-semibold uppercase tracking-[0.4px]"
                        style={{ color: '#8A8A95' }}
                      >
                        {p.l}
                      </div>
                      <div
                        className="font-display tabular-nums"
                        style={{
                          fontSize: 22,
                          fontWeight: 600,
                          marginTop: 6,
                          color: '#F5F2EA',
                        }}
                      >
                        {p.v}
                      </div>
                      <div
                        style={{
                          marginTop: 8,
                          height: 4,
                          borderRadius: 2,
                          overflow: 'hidden',
                          background: 'rgba(255,255,255,0.04)',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${(p.v / pipelineMax) * 100}%`,
                            background: p.c,
                            borderRadius: 2,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>

              <Panel>
                <PanelHeader
                  title="Revenue this month"
                  right={
                    <span
                      className="font-display tabular-nums"
                      style={{ fontSize: 13, fontWeight: 600, color: '#C9A84C' }}
                    >
                      {formatINRShort(totalRevThisMonth)}
                    </span>
                  }
                />
                <div style={{ padding: '14px 18px' }}>
                  <div style={{ height: 60 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={buckets} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                        <Tooltip
                          cursor={{ fill: 'rgba(201,168,76,0.06)' }}
                          content={<ChartTooltip />}
                        />
                        <Bar dataKey="revenue" radius={[2, 2, 0, 0]}>
                          {buckets.map((_, i) => (
                            <rect
                              key={i}
                              fill={i >= 12 ? '#C9A84C' : 'rgba(201,168,76,0.25)'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div
                    className="flex justify-between text-[10px]"
                    style={{ marginTop: 8, color: '#8A8A95' }}
                  >
                    <span>{buckets[0]?.name}</span>
                    <span>Today</span>
                  </div>
                </div>
              </Panel>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div>
      <div className="grid grid-cols-4 gap-[14px]">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-[100px] animate-pulse"
            style={{
              background: '#121214',
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 12,
            }}
          />
        ))}
      </div>
      <div
        className="grid gap-[14px]"
        style={{ marginTop: 14, gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1fr)' }}
      >
        <div
          className="h-[360px] animate-pulse"
          style={{
            background: '#121214',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 12,
          }}
        />
        <div
          className="h-[360px] animate-pulse"
          style={{
            background: '#121214',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 12,
          }}
        />
      </div>
    </div>
  );
}
