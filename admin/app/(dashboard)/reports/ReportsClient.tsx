'use client';
import { humanize } from '@/lib/labels';

import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { parseLocalDayKey, toLocalDayKey } from '@/lib/payment-math';
import {
  AGING_KEYS,
  AGING_LABELS,
  agingTotals,
  bookingFunnel,
  buildArLedger,
  groupInstallments,
  inRange,
  methodMix,
  monthKey,
  rate,
  toDate,
  upcomingDues,
  weddingFunnel,
  type AgingKey,
  type LooseInstallment,
  type LooseJob,
  type LoosePayment,
} from '@/lib/finance-analytics';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import Papa from 'papaparse';
import {
  Download,
  IndianRupee,
  CalendarCheck,
  TrendingUp,
  CreditCard,
  Calendar,
  Camera,
  AlertTriangle,
  Wallet,
  Clock,
} from 'lucide-react';
import AdminTopbar from '@/components/ui/AdminTopbar';
import { adminGet } from '@/lib/admin-fetch';

const CHART_THEME = {
  gridColor: '#2A2A3A',
  axisColor: '#6E6E78',
  tickColor: '#A1A1AC',
  tooltipBg: '#1A1A26',
  tooltipBorder: '#2A2A3A',
  barFill: '#C9A84C',
};

const SERVICE_COLORS: Record<string, string> = {
  wedding: '#C9A84C',
  portrait: '#8B5CF6',
  event: '#3B82F6',
  corporate: '#10B981',
  maternity: '#F59E0B',
  newborn: '#EF4444',
  birthday_pre_shoot: '#EC4899',
  birthday_shoot: '#F472B6',
  cradle_shoot: '#14B8A6',
  other: '#6B7280',
};

const SERVICE_LABELS: Record<string, string> = {
  wedding: 'Wedding',
  portrait: 'Portrait',
  event: 'Event',
  corporate: 'Corporate',
  maternity: 'Maternity',
  newborn: 'Newborn',
  birthday_pre_shoot: 'Birthday pre-shoot',
  birthday_shoot: 'Birthday shoot',
  cradle_shoot: 'Cradle shoot',
  other: 'Other',
};
const serviceLabel = (type: string) => SERVICE_LABELS[type] || humanize(type);

const AGING_COLORS: Record<AgingKey, string> = {
  current: '#65B998',
  '1-30': '#C9A84C',
  '31-60': '#D89D5C',
  '61-90': '#E38178',
  '90+': '#EF4444',
};

const METHOD_COLORS = [
  '#C9A84C',
  '#65B998',
  '#5A8AC9',
  '#B194D4',
  '#D89D5C',
  '#E38178',
  '#6B7280',
];

const DOMAIN_TARGETS = new Set([
  'wedding_advance',
  'booking_advance',
  'wedding_installment',
  'booking_installment',
  'advance',
  'installment',
]);

const formatRupees = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    // Show paise as two digits (₹42,500.50), never one (₹42,500.5).
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);

type TooltipPayload = { name?: string; value?: number; color?: string };

function ChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div
      className="px-4 py-3 rounded-lg text-sm shadow-xl"
      style={{
        background: CHART_THEME.tooltipBg,
        border: `1px solid ${CHART_THEME.tooltipBorder}`,
      }}
    >
      {label ? <p className="text-[#A1A1AC] text-xs mb-1">{label}</p> : null}
      {payload.map((p, i) => (
        <p
          key={i}
          className="font-semibold"
          style={{ color: p.color || '#fff' }}
        >
          {p.name}: ₹{Number(p.value ?? 0).toLocaleString('en-IN')}
        </p>
      ))}
    </div>
  );
}

function PieTooltip({
  active,
  payload,
  unit = 'bookings',
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  unit?: string;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  return (
    <div
      className="px-4 py-3 rounded-lg text-sm shadow-xl"
      style={{
        background: CHART_THEME.tooltipBg,
        border: `1px solid ${CHART_THEME.tooltipBorder}`,
      }}
    >
      <p className="text-[#F5F2EA] font-medium">{item.name}</p>
      <p className="text-[#A1A1AC]">
        {typeof item.value === 'number'
          ? unit === 'rupees'
            ? `₹${item.value.toLocaleString('en-IN')}`
            : `${item.value} ${unit}`
          : item.value}
      </p>
    </div>
  );
}

export interface Snapshot {
  bookings: LooseJob[];
  weddings: LooseJob[];
  payments: LoosePayment[];
  installments: LooseInstallment[];
}

export default function ReportsClient({
  initialSnapshot,
}: {
  initialSnapshot: Snapshot;
}) {
  const now = new Date();
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const [startDate, setStartDate] = useState(toLocalDayKey(sixMonthsAgo));
  const [endDate, setEndDate] = useState(toLocalDayKey(now));
  const [exportNote, setExportNote] = useState('');

  const startMs = parseLocalDayKey(startDate).getTime();
  const endMs = parseLocalDayKey(endDate).getTime() + 86_400_000;

  const { data, isLoading, isError, error } = useQuery<Snapshot>({
    queryKey: ['finance-snapshot', 'v2'],
    initialData: initialSnapshot,
    staleTime: 15_000,
    queryFn: async () => {
      const res = await adminGet('/api/admin/finance-snapshot');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ||
            `Failed to load finance (${res.status})`,
        );
      }
      return (await res.json()) as Snapshot;
    },
  });

  const chartsLoading = isLoading && !data;

  const byParent = useMemo(
    () => groupInstallments(data?.installments ?? []),
    [data?.installments],
  );

  const allJobs = useMemo(
    () => [...(data?.bookings ?? []), ...(data?.weddings ?? [])],
    [data],
  );

  const periodJobs = useMemo(
    () =>
      allJobs.filter((j) =>
        inRange(
          toDate(j.createdAt) ?? toDate(j.eventDate) ?? toDate(j.weddingDate),
          startMs,
          endMs,
        ),
      ),
    [allJobs, startMs, endMs],
  );

  const arRows = useMemo(
    () => buildArLedger(allJobs, byParent),
    [allJobs, byParent],
  );
  const aging = useMemo(() => agingTotals(arRows), [arRows]);
  const outstandingPaise = arRows.reduce((s, r) => s + r.outstandingPaise, 0);
  const overduePaise = arRows
    .filter((r) => r.daysOverdue > 0)
    .reduce((s, r) => s + r.outstandingPaise, 0);

  const collected = useMemo(() => {
    const monthMap = new Map<string, number>();
    let advancePaid = 0;
    let installmentPaid = 0;
    let ledgerPaid = 0;

    const addMonth = (when: Date | null, amount: number) => {
      if (!when || amount <= 0 || !inRange(when, startMs, endMs)) return;
      const key = monthKey(when);
      monthMap.set(key, (monthMap.get(key) || 0) + amount);
    };

    for (const job of allJobs) {
      if (job.advance?.status === 'paid') {
        const amt = job.advance.paidAmount ?? job.advance.amount ?? 0;
        const when =
          toDate(job.advance.paidAt) ?? toDate(job.createdAt);
        if (inRange(when, startMs, endMs)) {
          advancePaid += amt;
          addMonth(when, amt);
        }
      }
    }
    for (const inst of data?.installments ?? []) {
      if (inst.status !== 'paid') continue;
      const amt = inst.amount ?? 0;
      const when = toDate(inst.paidAt) ?? toDate(inst.dueDate);
      if (inRange(when, startMs, endMs)) {
        installmentPaid += amt;
        addMonth(when, amt);
      }
    }
    for (const p of data?.payments ?? []) {
      if (p.status !== 'paid') continue;
      const target = p.target ?? '';
      if (DOMAIN_TARGETS.has(target) || p.source === 'offline') continue;
      const when = toDate(p.paidAt) ?? toDate(p.createdAt);
      const amt = p.amount ?? 0;
      if (inRange(when, startMs, endMs)) {
        ledgerPaid += amt;
        addMonth(when, amt);
      }
    }

    // Offline payments are the audit trail for cash/UPI that may duplicate
    // domain stamps. Count them only when the parent advance/installment
    // stamp is missing for that window — already covered above. Include
    // offline rows that are *balance* targets (not on domain collections).
    for (const p of data?.payments ?? []) {
      if (p.status !== 'paid' || p.source !== 'offline') continue;
      if (p.target === 'advance' || p.target === 'installment') continue;
      const when = toDate(p.paidAt) ?? toDate(p.createdAt);
      const amt = p.amount ?? 0;
      if (inRange(when, startMs, endMs)) {
        ledgerPaid += amt;
        addMonth(when, amt);
      }
    }

    const paid = advancePaid + installmentPaid + ledgerPaid;
    const revenueByMonth = Array.from(monthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => {
        const [y, m] = month.split('-');
        const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1);
        return {
          month: d.toLocaleDateString('en-IN', {
            month: 'short',
            year: '2-digit',
          }),
          revenue: amount / 100,
        };
      });

    return { paid, advancePaid, installmentPaid, ledgerPaid, revenueByMonth };
  }, [allJobs, data?.installments, data?.payments, startMs, endMs]);

  const periodPayments = useMemo(
    () =>
      (data?.payments ?? []).filter(
        (p) =>
          p.status === 'paid' &&
          inRange(toDate(p.paidAt) ?? toDate(p.createdAt), startMs, endMs),
      ),
    [data?.payments, startMs, endMs],
  );
  const methods = useMemo(() => methodMix(periodPayments), [periodPayments]);
  const methodChart = methods.map((m, i) => ({
    name: m.name,
    value: Math.round(m.paise / 100),
    color: METHOD_COLORS[i % METHOD_COLORS.length],
  }));

  const jobName = (kind: string, id: string) => {
    const list = (kind === 'wedding' ? data?.weddings : data?.bookings) ?? [];
    const job = list.find(item => (item as { id?: string }).id === id) as { customerName?: string; brideName?: string; groomName?: string } | undefined;
    const name = job?.brideName && job?.groomName ? `${job.brideName} & ${job.groomName}` : job?.customerName;
    return `${name ?? 'Customer'} · ${kind === 'wedding' ? 'Wedding' : 'Booking'}`;
  };

  const dues = useMemo(
    () => upcomingDues(data?.installments ?? [], now, 60),
    [data?.installments],
  );

  const wFunnel = useMemo(
    () => weddingFunnel(data?.weddings ?? []),
    [data?.weddings],
  );
  const bFunnel = useMemo(
    () => bookingFunnel(data?.bookings ?? []),
    [data?.bookings],
  );

  const bookingsByService = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of data?.bookings ?? []) {
      if (!inRange(toDate(b.createdAt), startMs, endMs)) continue;
      const type = b.serviceType || 'other';
      map.set(type, (map.get(type) || 0) + 1);
    }
    const weddingsInRange = (data?.weddings ?? []).filter((w) =>
      inRange(toDate(w.createdAt), startMs, endMs),
    ).length;
    if (weddingsInRange) {
      map.set('wedding', (map.get('wedding') || 0) + weddingsInRange);
    }
    return Array.from(map.entries()).map(([name, value]) => ({
      name: serviceLabel(name),
      value,
      color: SERVICE_COLORS[name] || '#6B7280',
    }));
  }, [data, startMs, endMs]);

  const photographerPerformance = useMemo(() => {
    const map = new Map<
      string,
      { name: string; count: number; revenue: number; completed: number }
    >();
    for (const b of data?.bookings ?? []) {
      if (!b.assignedPhotographerId) continue;
      if (!inRange(toDate(b.createdAt), startMs, endMs)) continue;
      const id = b.assignedPhotographerId;
      const existing = map.get(id) || {
        name: b.assignedPhotographerName || 'Unknown',
        count: 0,
        revenue: 0,
        completed: 0,
      };
      existing.count += 1;
      const total =
        b.quotation?.totalAmount ?? b.price ?? 0;
      existing.revenue += total;
      if (b.status === 'completed' || b.status === 'delivered') {
        existing.completed += 1;
      }
      map.set(id, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [data?.bookings, startMs, endMs]);

  const weddingCount = periodJobs.filter((j) => j.kind === 'wedding').length;
  const bookingCount = periodJobs.filter((j) => j.kind === 'booking').length;
  const collectionRate = rate(collected.paid, collected.paid + outstandingPaise);
  const quoteAccept = rate(
    wFunnel.slice(2).reduce((s, x) => s + x.count, 0),
    wFunnel.slice(1).reduce((s, x) => s + x.count, 0),
  );
  const bookingConfirm = rate(
    bFunnel.slice(1).reduce((s, x) => s + x.count, 0),
    bFunnel.reduce((s, x) => s + x.count, 0),
  );

  const agingChart = AGING_KEYS.map((k) => ({
    name: AGING_LABELS[k],
    amount: Math.round(aging[k] / 100),
    fill: AGING_COLORS[k],
  }));

  function exportJobsCSV() {
    const rows = periodJobs.map((j) => {
      const ar = arRows.find((r) => r.id === j.id && r.kind === j.kind);
      return {
        Type: j.kind === 'wedding' ? 'Wedding' : 'Booking',
        ID: j.id,
        Customer: j.customerName || '',
        Service: j.kind === 'wedding' ? 'Wedding' : j.serviceType ? serviceLabel(j.serviceType) : '',
        Status: j.status ? humanize(j.status) : '',
        Photographer: j.assignedPhotographerName || '',
        'Contract (₹)': ar
          ? ar.totalPaise / 100
          : (j.quotation?.totalAmount ?? j.price ?? 0) / 100,
        'Received (₹)': ar ? ar.receivedPaise / 100 : '',
        'Outstanding (₹)': ar ? ar.outstandingPaise / 100 : '',
        Created: toDate(j.createdAt)?.toISOString().split('T')[0] || '',
      };
    });
    setExportNote(downloadCsv(rows, `jobs-${startDate}-to-${endDate}.csv`) ? '' : 'No jobs in these dates, so there is nothing to download.');
  }

  function exportArCSV() {
    const rows = arRows.map((r) => ({
      Type: r.kind === 'wedding' ? 'Wedding' : 'Booking',
      ID: r.id,
      Customer: r.name,
      Bucket: AGING_LABELS[r.aging],
      'Days overdue': Math.max(0, r.daysOverdue),
      'Due on': r.dueOn.toISOString().split('T')[0],
      'Contract (₹)': r.totalPaise / 100,
      'Received (₹)': r.receivedPaise / 100,
      'Outstanding (₹)': r.outstandingPaise / 100,
    }));
    setExportNote(downloadCsv(rows, `ar-aging-${startDate}.csv`) ? '' : 'No customer balances are open, so there is nothing to download.');
  }

  return (
    <div className="flex flex-col h-full animate-fade-in">
      <AdminTopbar
        title="Finance"
        sub={`${bookingCount} bookings · ${weddingCount} weddings · ${formatRupees(collected.paid)} collected`}
        actions={
          <div className="flex items-center gap-2">
            <ExportBtn onClick={exportJobsCSV} label="Download jobs" />
            <ExportBtn onClick={exportArCSV} label="Download balances" />
          </div>
        }
      />

      <div className="flex-1 overflow-auto" style={{ padding: 22 }}>
        <div className="space-y-[14px]">
          {isError ? (
            <p className="text-[13px] text-[#E38178]">
              {error instanceof Error
                ? error.message
                : 'Could not load finance data.'}
            </p>
          ) : null}
          <div className="flex flex-wrap items-end gap-4">
            <DateField
              label="From"
              value={startDate}
              onChange={setStartDate}
            />
            <DateField label="To" value={endDate} onChange={setEndDate} />
            <p className="text-[11px] text-[#A1A1AC] pb-2">
              Money received uses these dates. Customer balances show what is owed now.
            </p>
          </div>
          {startDate > endDate && <p role="alert" className="text-[12px] text-amber-300">The “From” date is after the “To” date. Swap them to see this period.</p>}
          {exportNote && <p role="status" className="text-[12px] text-[#A1A1AC]">{exportNote}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Kpi
              label="Money received"
              value={formatRupees(collected.paid)}
              icon={IndianRupee}
              color="text-emerald-400"
              bg="bg-emerald-500/10"
              border="border-emerald-500/20"
              loading={chartsLoading}
              sub={`Advance ${formatRupees(collected.advancePaid)} · Parts ${formatRupees(collected.installmentPaid)}`}
            />
            <Kpi
              label="Customers still owe"
              value={formatRupees(outstandingPaise)}
              icon={Wallet}
              color="text-amber-400"
              bg="bg-amber-500/10"
              border="border-amber-500/20"
              loading={chartsLoading}
              sub={
                collectionRate != null
                  ? `${collectionRate}% of quoted prices received`
                  : 'No contracted jobs yet'
              }
            />
            <Kpi
              label="Overdue"
              value={formatRupees(overduePaise)}
              icon={AlertTriangle}
              color="text-red-400"
              bg="bg-red-500/10"
              border="border-red-500/20"
              loading={chartsLoading}
              sub={`${arRows.filter((r) => r.daysOverdue > 0).length} jobs past due`}
            />
            <Kpi
              label="Jobs in range"
              value={periodJobs.length}
              icon={CalendarCheck}
              color="text-blue-400"
              bg="bg-blue-500/10"
              border="border-blue-500/20"
              loading={chartsLoading}
              sub={`${bookingCount} bookings · ${weddingCount} weddings`}
            />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
            <div className="xl:col-span-3 bg-[#121214] border border-[#2A2A3A] rounded-2xl p-6">
              <h3 className="font-semibold text-[#F5F2EA] mb-6 flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-gold" />
                Monthly collections
              </h3>
              {collected.revenueByMonth.length > 0 ? (
                <ResponsiveContainer width="100%" height={320}>
                  <BarChart data={collected.revenueByMonth}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={CHART_THEME.gridColor}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="month"
                      stroke={CHART_THEME.axisColor}
                      tick={{ fill: CHART_THEME.tickColor, fontSize: 12 }}
                      axisLine={{ stroke: CHART_THEME.gridColor }}
                      tickLine={false}
                    />
                    <YAxis
                      stroke={CHART_THEME.axisColor}
                      tick={{ fill: CHART_THEME.tickColor, fontSize: 12 }}
                      tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      content={<ChartTooltip />}
                      cursor={{ fill: 'rgba(201,168,76,0.06)' }}
                    />
                    <Bar
                      dataKey="revenue"
                      name="Collected"
                      fill={CHART_THEME.barFill}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart loading={chartsLoading} />
              )}
            </div>

            <div className="xl:col-span-2 bg-[#121214] border border-[#2A2A3A] rounded-2xl p-6">
              <h3 className="font-semibold text-[#F5F2EA] mb-6">Jobs by service</h3>
              {bookingsByService.length > 0 ? (
                <ResponsiveContainer width="100%" height={320}>
                  <PieChart>
                    <Pie
                      data={bookingsByService}
                      cx="50%"
                      cy="45%"
                      innerRadius={55}
                      outerRadius={95}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="none"
                    >
                      {bookingsByService.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<PieTooltip />} />
                    <Legend
                      wrapperStyle={{
                        color: CHART_THEME.tickColor,
                        fontSize: 12,
                      }}
                      iconType="circle"
                      iconSize={8}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart loading={chartsLoading} />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
            <div className="xl:col-span-3 bg-[#121214] border border-[#2A2A3A] rounded-2xl p-6">
              <h3 className="font-semibold text-[#F5F2EA] mb-2 flex items-center gap-2">
                <Clock className="w-5 h-5 text-gold" />
                How long payments have been due
              </h3>
              <p className="text-[11px] text-[#A1A1AC] mb-6">
                Open contract balance after paid advances and installments.
              </p>
              {arRows.length > 0 ? (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={agingChart}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={CHART_THEME.gridColor}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      stroke={CHART_THEME.axisColor}
                      tick={{ fill: CHART_THEME.tickColor, fontSize: 11 }}
                      axisLine={{ stroke: CHART_THEME.gridColor }}
                      tickLine={false}
                    />
                    <YAxis
                      stroke={CHART_THEME.axisColor}
                      tick={{ fill: CHART_THEME.tickColor, fontSize: 12 }}
                      tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      content={<ChartTooltip />}
                      cursor={{ fill: 'rgba(201,168,76,0.06)' }}
                    />
                    <Bar
                      dataKey="amount"
                      name="Outstanding"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={56}
                    >
                      {agingChart.map((e, i) => (
                        <Cell key={i} fill={e.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart loading={chartsLoading} label="Nothing outstanding." />
              )}
            </div>

            <div className="xl:col-span-2 bg-[#121214] border border-[#2A2A3A] rounded-2xl p-6">
              <h3 className="font-semibold text-[#F5F2EA] mb-6 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-gold" />
                How money arrived
              </h3>
              {methodChart.length > 0 ? (
                <ResponsiveContainer width="100%" height={280}>
                  <PieChart>
                    <Pie
                      data={methodChart}
                      cx="50%"
                      cy="45%"
                      innerRadius={50}
                      outerRadius={88}
                      paddingAngle={4}
                      dataKey="value"
                      stroke="none"
                    >
                      {methodChart.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<PieTooltip unit="rupees" />} />
                    <Legend
                      wrapperStyle={{
                        color: CHART_THEME.tickColor,
                        fontSize: 12,
                      }}
                      iconType="circle"
                      iconSize={8}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart loading={chartsLoading} />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <FunnelCard
              title="Wedding pipeline"
              steps={wFunnel}
              hint={
                quoteAccept != null
                  ? `${quoteAccept}% of quoted weddings moved past quote`
                  : undefined
              }
            />
            <FunnelCard
              title="Booking pipeline"
              steps={bFunnel}
              hint={
                bookingConfirm != null
                  ? `${bookingConfirm}% of requests confirmed or later`
                  : undefined
              }
            />
          </div>

          <div className="bg-[#121214] border border-[#2A2A3A] rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#2A2A3A] flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-gold" />
              <h3
                className="font-semibold text-[#F5F2EA]"
                style={{ fontFamily: 'Outfit, sans-serif' }}
              >
                Largest open balances
              </h3>
            </div>
            <SimpleTable
              loading={chartsLoading}
              empty="No outstanding contracts."
              cols={['Customer', 'Type', 'Due since', 'Received', 'Still owed']}
              rows={arRows.slice(0, 12).map((r) => [
                r.name,
                r.kind,
                r.daysOverdue > 0
                  ? `${AGING_LABELS[r.aging]} · ${r.daysOverdue}d`
                  : AGING_LABELS[r.aging],
                formatRupees(r.receivedPaise),
                formatRupees(r.outstandingPaise),
              ])}
            />
          </div>

          <div className="bg-[#121214] border border-[#2A2A3A] rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#2A2A3A] flex items-center gap-2">
              <Calendar className="w-5 h-5 text-gold" />
              <h3
                className="font-semibold text-[#F5F2EA]"
                style={{ fontFamily: 'Outfit, sans-serif' }}
              >
                Installments due in 60 days
              </h3>
            </div>
            <SimpleTable
              loading={chartsLoading}
              empty="No upcoming part-payments."
              cols={['Due', 'Job', 'Status', 'Amount']}
              rows={dues.slice(0, 16).map((d) => [
                d.dueDate.toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                }),
                jobName(d.parentKind, d.parentId),
                d.overdue ? 'Overdue' : humanize(d.status),
                formatRupees(d.amountPaise),
              ])}
            />
          </div>

          <div className="bg-[#121214] border border-[#2A2A3A] rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#2A2A3A] flex items-center gap-2">
              <Camera className="w-5 h-5 text-gold" />
              <h3
                className="font-semibold text-[#F5F2EA]"
                style={{ fontFamily: 'Outfit, sans-serif' }}
              >
                Photographer performance
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left bg-[#1A1A26]">
                    {['#', 'Photographer', 'Bookings', 'Completed', 'Contract value'].map(
                      (h) => (
                        <th
                          key={h}
                          className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium"
                        >
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {photographerPerformance.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-5 py-12 text-center text-gray-500"
                      >
                        {chartsLoading ? 'Loading…' : 'No data for this period.'}
                      </td>
                    </tr>
                  ) : (
                    photographerPerformance.map((p, i) => (
                      <tr
                        key={i}
                        className="border-b border-white/5 hover:bg-[#1A1A26] transition-colors duration-150"
                      >
                        <td className="px-5 py-4 text-gray-500">{i + 1}</td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-gold/20 to-gold/5 flex items-center justify-center text-[10px] font-bold text-gold border border-gold/20">
                              {p.name?.charAt(0)?.toUpperCase()}
                            </div>
                            <span className="text-[#F5F2EA] font-medium">
                              {p.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-gray-300">{p.count}</td>
                        <td className="px-5 py-4 text-gray-300">
                          {p.completed}
                        </td>
                        <td className="px-5 py-4 text-gold font-semibold">
                          {formatRupees(p.revenue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function downloadCsv(rows: object[], filename: string): boolean {
  if (!rows.length) return false;
  // Customer-entered names must not run as spreadsheet formulas.
  const csv = Papa.unparse(rows, { escapeFormulae: true });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}

function ExportBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-[6px]"
      style={{
        padding: '8px 14px',
        background: 'transparent',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 8,
        fontSize: 12,
        color: '#A1A1AC',
        fontWeight: 500,
      }}
    >
      <Download className="w-[12px] h-[12px]" />
      {label}
    </button>
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="text-[11px] text-gray-500 uppercase tracking-wider font-medium block mb-1.5">
        {label}
      </label>
      <div className="relative">
        <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
        <input
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="bg-[#121214] border border-[#2A2A3A] rounded-lg pl-10 pr-4 py-2.5 text-sm text-[#F5F2EA] outline-none transition-all focus:border-gold/50 w-44"
        />
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  icon: Icon,
  color,
  bg,
  border,
  loading,
  sub,
}: {
  label: string;
  value: ReactNode;
  icon: typeof IndianRupee;
  color: string;
  bg: string;
  border: string;
  loading?: boolean;
  sub?: string;
}) {
  return (
    <div
      className={cn(
        'bg-[#121214] border rounded-2xl p-6 relative overflow-hidden',
        border,
      )}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[11px] font-medium text-[#A1A1AC] uppercase tracking-wider">
            {label}
          </p>
          <p className="text-2xl font-bold mt-2 text-[#F5F2EA]">
            {loading ? (
              <span className="inline-block w-16 h-7 bg-white/5 rounded animate-pulse" />
            ) : (
              value
            )}
          </p>
          {sub ? (
            <p className="text-[11px] text-[#A1A1AC] mt-1.5">{sub}</p>
          ) : null}
        </div>
        <div className={cn('p-3 rounded-xl', bg)}>
          <Icon className={cn('w-5 h-5', color)} />
        </div>
      </div>
    </div>
  );
}

function FunnelCard({
  title,
  steps,
  hint,
}: {
  title: string;
  steps: { key: string; label: string; count: number }[];
  hint?: string;
}) {
  const max = Math.max(1, ...steps.map((s) => s.count));
  return (
    <div className="bg-[#121214] border border-[#2A2A3A] rounded-2xl p-6">
      <h3 className="font-semibold text-[#F5F2EA] mb-1">{title}</h3>
      {hint ? (
        <p className="text-[11px] text-[#A1A1AC] mb-4">{hint}</p>
      ) : (
        <div className="mb-4" />
      )}
      <div className="space-y-2.5">
        {steps.map((s) => (
          <div key={s.key}>
            <div className="flex justify-between text-[12px] mb-1">
              <span className="text-[#A1A1AC]">{s.label}</span>
              <span className="text-[#F5F2EA] tabular-nums">{s.count}</span>
            </div>
            <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
              <div
                className="h-full rounded-full bg-gold/80"
                style={{ width: `${Math.round((s.count / max) * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SimpleTable({
  cols,
  rows,
  loading,
  empty,
}: {
  cols: string[];
  rows: (string | number)[][];
  loading?: boolean;
  empty: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left bg-[#1A1A26]">
            {cols.map((h) => (
              <th
                key={h}
                className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={cols.length}
                className="px-5 py-12 text-center text-gray-500"
              >
                {loading ? 'Loading…' : empty}
              </td>
            </tr>
          ) : (
            rows.map((row, i) => (
              <tr
                key={i}
                className="border-b border-white/5 hover:bg-[#1A1A26] transition-colors duration-150"
              >
                {row.map((cell, j) => (
                  <td
                    key={j}
                    className={cn(
                      'px-5 py-4',
                      j === row.length - 1
                        ? 'text-gold font-semibold'
                        : 'text-gray-300',
                    )}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function EmptyChart({
  loading,
  label = 'No data for this period.',
}: {
  loading?: boolean;
  label?: string;
}) {
  return (
    <div className="h-[280px] flex items-center justify-center text-gray-500 text-sm">
      {loading ? 'Loading…' : label}
    </div>
  );
}
