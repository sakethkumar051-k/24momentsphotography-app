'use client';

import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  collection,
  query,
  where,
  getDocs,
  Timestamp,
  limit,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { formatCurrency, cn } from '@/lib/utils';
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
} from 'lucide-react';
import AdminTopbar from '@/components/ui/AdminTopbar';

// ─── Chart Theme ────────────────────────────────────────────
const CHART_THEME = {
  gridColor: '#2A2A3A',
  axisColor: '#4A4A5A',
  tickColor: '#8A8A9A',
  tooltipBg: '#1A1A26',
  tooltipBorder: '#2A2A3A',
  barFill: '#C9A84C',
  lineStroke: '#C9A84C',
};

const SERVICE_COLORS: Record<string, string> = {
  wedding: '#C9A84C',
  portrait: '#8B5CF6',
  event: '#3B82F6',
  corporate: '#10B981',
  maternity: '#F59E0B',
  newborn: '#EF4444',
  other: '#6B7280',
};

const SERVICE_LABELS: Record<string, string> = {
  wedding: 'Wedding',
  portrait: 'Portrait',
  event: 'Event',
  corporate: 'Corporate',
  maternity: 'Maternity',
  newborn: 'Newborn',
  other: 'Other',
};

const formatRupees = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(paise / 100);

// ─── Types ──────────────────────────────────────────────────
interface BookingData {
  id: string;
  serviceType: string;
  status: string;
  price: number | null;
  paymentStatus: string;
  assignedPhotographerId: string | null;
  assignedPhotographerName: string | null;
  customerName: string;
  eventDate: { toDate: () => Date };
  createdAt: { toDate: () => Date };
}

interface PaymentData {
  id: string;
  amount: number;
  status: string;
  paidAt: { toDate: () => Date } | null;
  createdAt: { toDate: () => Date };
}

// ─── Custom Tooltip ─────────────────────────────────────────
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
      <p className="text-[#8A8A9A] text-xs mb-1">{label}</p>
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
}: {
  active?: boolean;
  payload?: TooltipPayload[];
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
      <p className="text-white font-medium capitalize">{item.name}</p>
      <p className="text-[#8A8A9A]">{item.value ?? 0} bookings</p>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════
export default function ReportsPage() {
  const now = new Date();

  // Default: last 6 months
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const [startDate, setStartDate] = useState(
    sixMonthsAgo.toISOString().split('T')[0],
  );
  const [endDate, setEndDate] = useState(now.toISOString().split('T')[0]);

  const startTs = Timestamp.fromDate(new Date(startDate));
  const endTs = Timestamp.fromDate(
    new Date(new Date(endDate).getTime() + 86400000),
  );

  const { data: bookings, isLoading: bookingsLoading } = useQuery<BookingData[]>({
    queryKey: ['report-bookings', startDate, endDate],
    queryFn: async () => {
      const snap = await getDocs(
        query(
          collection(clientDb, 'bookings'),
          where('createdAt', '>=', startTs),
          where('createdAt', '<=', endTs),
          limit(5000),
        ),
      );
      return snap.docs.map(
        (d) => ({ id: d.id, ...d.data() } as BookingData),
      );
    },
  });

  const { data: payments, isLoading: paymentsLoading } = useQuery<PaymentData[]>({
    queryKey: ['report-payments', startDate, endDate],
    queryFn: async () => {
      const snap = await getDocs(
        query(
          collection(clientDb, 'payments'),
          where('createdAt', '>=', startTs),
          where('createdAt', '<=', endTs),
          limit(10000),
        ),
      );
      return snap.docs.map(
        (d) => ({ id: d.id, ...d.data() } as PaymentData),
      );
    },
  });

  const isLoading = bookingsLoading || paymentsLoading;

  // Revenue by month (bar chart)
  const revenueByMonth = useMemo(() => {
    if (!payments) return [];
    const map = new Map<string, number>();
    payments
      .filter((p) => p.status === 'paid' && p.paidAt)
      .forEach((p) => {
        const d = p.paidAt!.toDate();
        const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        map.set(key, (map.get(key) || 0) + p.amount);
      });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => {
        const [y, m] = month.split('-');
        const d = new Date(parseInt(y), parseInt(m) - 1);
        return {
          month: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
          revenue: amount / 100,
        };
      });
  }, [payments]);

  // Bookings by service type (pie chart)
  const bookingsByService = useMemo(() => {
    if (!bookings) return [];
    const map = new Map<string, number>();
    bookings.forEach((b) => {
      const type = b.serviceType || 'other';
      map.set(type, (map.get(type) || 0) + 1);
    });
    return Array.from(map.entries()).map(([name, value]) => ({
      name: SERVICE_LABELS[name] || name,
      value,
      color: SERVICE_COLORS[name] || '#6B7280',
    }));
  }, [bookings]);

  // Photographer performance
  const photographerPerformance = useMemo(() => {
    if (!bookings) return [];
    const map = new Map<
      string,
      { name: string; count: number; revenue: number; completed: number }
    >();
    bookings
      .filter((b) => b.assignedPhotographerId)
      .forEach((b) => {
        const id = b.assignedPhotographerId!;
        const existing = map.get(id) || {
          name: b.assignedPhotographerName || 'Unknown',
          count: 0,
          revenue: 0,
          completed: 0,
        };
        existing.count += 1;
        existing.revenue += b.price || 0;
        if (b.status === 'completed' || b.status === 'delivered') {
          existing.completed += 1;
        }
        map.set(id, existing);
      });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [bookings]);

  // Payment summary
  const paymentSummary = useMemo(() => {
    if (!payments) return { total: 0, paid: 0, pending: 0, failed: 0 };
    let paid = 0,
      pending = 0,
      failed = 0;
    payments.forEach((p) => {
      if (p.status === 'paid') paid += p.amount;
      else if (p.status === 'created') pending += p.amount;
      else if (p.status === 'failed') failed += p.amount;
    });
    return { total: paid + pending + failed, paid, pending, failed };
  }, [payments]);

  function exportCSV() {
    if (!bookings) return;
    const rows = bookings.map((b) => ({
      BookingID: b.id,
      Customer: b.customerName,
      Service: b.serviceType,
      Status: b.status,
      Photographer: b.assignedPhotographerName || '',
      'Price (₹)': b.price ? b.price / 100 : '',
      Payment: b.paymentStatus,
      EventDate: b.eventDate
        ? b.eventDate.toDate().toISOString().split('T')[0]
        : '',
      Created: b.createdAt
        ? b.createdAt.toDate().toISOString().split('T')[0]
        : '',
    }));

    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bookings-report-${startDate}-to-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col h-full animate-fade-in">
      <AdminTopbar
        title="Finance"
        sub={`${bookings?.length ?? 0} bookings · ${formatRupees(paymentSummary.paid)} collected`}
        actions={
          <button
            onClick={exportCSV}
            disabled={!bookings?.length}
            className="flex items-center gap-[6px] disabled:opacity-40"
            style={{
              padding: '8px 14px',
              background: 'transparent',
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 8,
              fontSize: 12,
              color: '#8A8A95',
              fontWeight: 500,
            }}
          >
            <Download className="w-[12px] h-[12px]" />
            Export
          </button>
        }
      />

      <div className="flex-1 overflow-auto" style={{ padding: 22 }}>
        <div className="space-y-[14px]">

      {/* Date range */}
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label className="text-[11px] text-gray-500 uppercase tracking-wider font-medium block mb-1.5">
            From
          </label>
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-[#12121A] border border-[#2A2A3A] rounded-lg pl-10 pr-4 py-2.5 text-sm text-white outline-none transition-all focus:border-gold/50 w-44"
            />
          </div>
        </div>
        <div>
          <label className="text-[11px] text-gray-500 uppercase tracking-wider font-medium block mb-1.5">
            To
          </label>
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-[#12121A] border border-[#2A2A3A] rounded-lg pl-10 pr-4 py-2.5 text-sm text-white outline-none transition-all focus:border-gold/50 w-44"
            />
          </div>
        </div>
      </div>

      {/* Payment summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {[
          {
            label: 'Total Collected',
            value: formatRupees(paymentSummary.paid),
            icon: IndianRupee,
            color: 'text-emerald-400',
            bg: 'bg-emerald-500/10',
            border: 'border-emerald-500/20',
          },
          {
            label: 'Pending Payments',
            value: formatRupees(paymentSummary.pending),
            icon: CreditCard,
            color: 'text-amber-400',
            bg: 'bg-amber-500/10',
            border: 'border-amber-500/20',
          },
          {
            label: 'Total Bookings',
            value: bookings?.length ?? 0,
            icon: CalendarCheck,
            color: 'text-blue-400',
            bg: 'bg-blue-500/10',
            border: 'border-blue-500/20',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={cn(
                'bg-[#12121A] border rounded-2xl p-6 relative overflow-hidden',
                card.border,
              )}
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-medium text-[#8A8A9A] uppercase tracking-wider">
                    {card.label}
                  </p>
                  <p className="text-2xl font-bold mt-2 text-white">
                    {isLoading ? (
                      <span className="inline-block w-16 h-7 bg-white/5 rounded animate-pulse" />
                    ) : (
                      card.value
                    )}
                  </p>
                </div>
                <div className={cn('p-3 rounded-xl', card.bg)}>
                  <Icon className={cn('w-5 h-5', card.color)} />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        {/* Revenue bar chart */}
        <div className="xl:col-span-3 bg-[#12121A] border border-[#2A2A3A] rounded-2xl p-6">
          <h3 className="font-semibold text-white mb-6 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-gold" />
            Monthly Revenue
          </h3>
          {revenueByMonth.length > 0 ? (
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={revenueByMonth}>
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
                <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(201,168,76,0.06)' }} />
                <Bar
                  dataKey="revenue"
                  name="Revenue"
                  fill={CHART_THEME.barFill}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[320px] flex items-center justify-center text-gray-500 text-sm">
              {isLoading ? 'Loading…' : 'No revenue data for this period.'}
            </div>
          )}
        </div>

        {/* Service type pie chart */}
        <div className="xl:col-span-2 bg-[#12121A] border border-[#2A2A3A] rounded-2xl p-6">
          <h3 className="font-semibold text-white mb-6">Bookings by Service</h3>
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
            <div className="h-[320px] flex items-center justify-center text-gray-500 text-sm">
              {isLoading ? 'Loading…' : 'No booking data.'}
            </div>
          )}
        </div>
      </div>

      {/* Photographer performance table */}
      <div className="bg-[#12121A] border border-[#2A2A3A] rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#2A2A3A] flex items-center gap-2">
          <Camera className="w-5 h-5 text-gold" />
          <h3
            className="font-semibold text-white"
            style={{ fontFamily: 'Outfit, sans-serif' }}
          >
            Photographer Performance
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left bg-[#1A1A26]">
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#8A8A9A] font-medium">
                  #
                </th>
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#8A8A9A] font-medium">
                  Photographer
                </th>
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#8A8A9A] font-medium">
                  Bookings
                </th>
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#8A8A9A] font-medium">
                  Completed
                </th>
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#8A8A9A] font-medium">
                  Revenue Generated
                </th>
              </tr>
            </thead>
            <tbody>
              {photographerPerformance.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    {isLoading ? 'Loading…' : 'No data for this period.'}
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
                        <span className="text-white font-medium">{p.name}</span>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-gray-300">{p.count}</td>
                    <td className="px-5 py-4 text-gray-300">{p.completed}</td>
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
