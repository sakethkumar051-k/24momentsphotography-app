'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { adminGet } from '@/lib/admin-fetch';
import { reviveTimestamps } from '@/lib/revive-timestamps';
import { formatDate, formatCurrency, shortId, bookingStatusColor, cn } from '@/lib/utils';
import AdminTopbar from '@/components/ui/AdminTopbar';
import { humanize } from '@/lib/labels';
import { SHOOT_LABELS } from '@/lib/shoot-catalogue';
import LoadError from '@/components/studio/LoadError';
import AccountDeletionQueue from '@/components/AccountDeletionQueue';
import { useDialog } from '@/hooks/useDialog';
import {
  Search,
  Users,
  Phone,
  Mail,
  X,
  Eye,
  Calendar,
  MapPin,
  IndianRupee,
  ChevronDown,
} from 'lucide-react';

// ─── Types ──────────────────────────────────────────────────
interface CustomerRow {
  uid: string;
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  createdAt: { toDate: () => Date };
  totalBookings: number;
  totalPaid: number;
}

interface CustomerBooking {
  id: string;
  kind?: 'booking' | 'wedding';
  customLabel?: string;
  serviceType: string;
  status: string;
  eventDate: { toDate: () => Date };
  eventLocation: string;
  price: number | null;
  paymentStatus: string;
  advance?: { status?: string | null } | null;
  assignedPhotographerName: string | null;
  createdAt: { toDate: () => Date };
}

interface CustomerStats {
  totalBookings: number;
  totalPaid: number; // in paise
}

const SERVICE_LABELS: Record<string, string> = {
  wedding: 'Wedding',
  portrait: 'Portrait',
  event: 'Event',
  corporate: 'Corporate',
  maternity: 'Maternity',
  newborn: 'Newborn',
  birthday: 'Birthday photography',
  baby_shoot: 'Baby photography',
  pre_wedding: 'Pre-wedding shoot',
  other: 'Other',
};

/** The stored paymentStatus stays 'unpaid' after an advance, so show what was actually received. */
function paymentLabel(b: CustomerBooking): string {
  if (b.paymentStatus === 'paid') return 'Paid';
  if (b.paymentStatus === 'See payments') return 'See payments';
  if (b.advance?.status === 'paid') return 'Advance paid';
  if (b.paymentStatus === 'requested') return 'Payment requested';
  return 'Unpaid';
}

const formatRupees = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    // Show paise as two digits (₹42,500.50), never one (₹42,500.5).
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);

// ─── Hooks ──────────────────────────────────────────────────
function useCustomers() {
  return useQuery({
    queryKey: ['customers'],
    queryFn: async () => {
      const response = await adminGet('/api/admin/customers');
      if (!response.ok) throw new Error('Could not load customers');
      return reviveTimestamps((await response.json()).customers) as CustomerRow[];
    },
  });
}

function useCustomerStats(customers: CustomerRow[] | undefined) {
  const data = useMemo(() => new Map<string, CustomerStats>((customers ?? []).map(customer => [customer.uid, {
    totalBookings: customer.totalBookings, totalPaid: customer.totalPaid,
  }])), [customers]);
  return { data };
}

// ═══════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════
export default function CustomersPage() {
  const { data: customers, isLoading, isError, refetch } = useCustomers();
  const { data: statsMap } = useCustomerStats(customers);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRow | null>(null);

  const filtered = useMemo(() => {
    if (!customers) return [];
    if (!searchQuery) return customers;
    const q = searchQuery.toLowerCase();
    return customers.filter(
      (c) =>
        c.name?.toLowerCase().includes(q) ||
        c.email?.toLowerCase().includes(q) ||
        c.phone?.includes(q),
    );
  }, [customers, searchQuery]);

  return (
    <div className="flex flex-col h-full animate-fade-in">
      <AdminTopbar
        title="Customers"
        sub={`${customers?.length ?? 0} contacts`}
      />

      <div className="flex-1 overflow-auto" style={{ padding: 22 }}>
        <div className="space-y-[14px]">
        {isError && <LoadError subject="customers" retry={() => { void refetch(); }} />}
        <AccountDeletionQueue />

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search by name, email, phone..."
          className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg pl-10 pr-4 py-2.5 text-sm text-[#F5F2EA] placeholder:text-gray-500 outline-none transition-all focus:border-gold/50 focus:ring-2 focus:ring-gold/20"
        />
      </div>

      {/* Table */}
      <div className="bg-[#121214] border border-[#2A2A3A] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table aria-label="customers" className="studio-mobile-table w-full text-sm">
            <thead>
              <tr className="text-left bg-[#1A1A26]">
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                  Name
                </th>
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                  Email
                </th>
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                  Phone
                </th>
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                  Total Jobs
                </th>
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                  Total Paid
                </th>
                <th className="px-5 py-3.5 text-[11px] uppercase tracking-[1px] text-[#A1A1AC] font-medium">
                  Joined Date
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoading
                ? Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="border-b border-white/5">
                      <td className="px-5 py-4" colSpan={6}>
                        <div className="h-4 bg-white/5 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))
                : filtered.map((c) => {
                    const stats = statsMap?.get(c.uid);
                    return (
                      <tr
                        key={c.uid}
                        className="border-b border-white/5 hover:bg-[#1A1A26] transition-colors duration-150 cursor-pointer"
                        onClick={() => setSelectedCustomer(c)}
                      >
                        <td data-label="Name" className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-gold/20 to-gold/5 flex items-center justify-center text-xs font-semibold text-gold border border-gold/20">
                              {c.name?.charAt(0)?.toUpperCase() || '?'}
                            </div>
                            <button className="text-[#F5F2EA] font-semibold text-left" aria-label={`Open customer ${c.name}`} onClick={() => setSelectedCustomer(c)}>{c.name}</button>
                          </div>
                        </td>
                        <td data-label="Email" className="px-5 py-4 text-gray-400">
                          <span className="flex items-center gap-1.5">
                            <Mail className="w-3 h-3 text-gray-500" />
                            {c.email}
                          </span>
                        </td>
                        <td data-label="Phone" className="px-5 py-4 text-gray-400">
                          <span className="flex items-center gap-1.5">
                            <Phone className="w-3 h-3 text-gray-500" />
                            {c.phone || '—'}
                          </span>
                        </td>
                        <td data-label="Bookings" className="px-5 py-4 text-gray-300 text-center">
                          {stats?.totalBookings ?? 0}
                        </td>
                        <td data-label="Money received" className="px-5 py-4">
                          <span className="text-gold font-medium">
                            {stats?.totalPaid ? formatRupees(stats.totalPaid) : '₹0'}
                          </span>
                        </td>
                        <td data-label="Customer since" className="px-5 py-4 text-gray-400">
                          {c.createdAt ? formatDate(c.createdAt) : '—'}
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>

        {!isLoading && !isError && filtered.length === 0 && (
          <div className="text-center py-16 text-gray-500">
            No customers found.
          </div>
        )}
      </div>
        </div>
      </div>

      {/* Customer Detail Slide-over */}
      {selectedCustomer && (
        <CustomerDetail
          customer={selectedCustomer}
          stats={statsMap?.get(selectedCustomer.uid)}
          onClose={() => setSelectedCustomer(null)}
        />
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// CUSTOMER DETAIL SLIDE-OVER
// ═══════════════════════════════════════════════════════════════
function CustomerDetail({
  customer,
  stats,
  onClose,
}: {
  customer: CustomerRow;
  stats?: CustomerStats;
  onClose: () => void;
}) {
  const dialog = useDialog(onClose);
  const [bookings, setBookings] = useState<CustomerBooking[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);
  const [bookingsError, setBookingsError] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    setLoadingBookings(true);
    let active = true;
    setBookingsError(false);
    adminGet(`/api/admin/customers?customerId=${encodeURIComponent(customer.uid)}`)
      .then(async response => {
        if (!response.ok) throw new Error('Could not load customer bookings');
        const body = await response.json();
        if (active) setBookings(reviveTimestamps(body.bookings) as CustomerBooking[]);
      })
      .catch(() => { if (active) setBookingsError(true); })
      .finally(() => { if (active) setLoadingBookings(false); });
    return () => { active = false; };
  }, [customer.uid, reload]);

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 z-40 animate-fade-in"
        onClick={onClose}
      />

      {/* Panel */}
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Customer details: ${customer.name}`} className="fixed top-0 right-0 bottom-0 w-full max-w-[480px] z-50 bg-[#121214] border-l border-[#2A2A3A] flex flex-col animate-slide-in-right">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 min-h-16 py-3 border-b border-[#2A2A3A] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-gold/20 to-gold/5 flex items-center justify-center text-sm font-bold text-gold border border-gold/20">
              {customer.name?.charAt(0)?.toUpperCase() || '?'}
            </div>
            <div className="min-w-0 break-words">
              <h3
                className="font-semibold text-[#F5F2EA] text-sm"
                style={{ fontFamily: 'Outfit, sans-serif' }}
              >
                {customer.name}
              </h3>
              <p className="text-xs text-gray-500">since {customer.createdAt ? formatDate(customer.createdAt) : '—'}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close customer details"
            className="p-3 shrink-0 rounded-lg hover:bg-white/10 text-gray-400 hover:text-[#F5F2EA] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Contact Info */}
          <div className="bg-[#121214]/60 rounded-xl p-4 border border-[#2A2A3A]/60 space-y-3">
            <h4 className="text-xs font-semibold text-gold uppercase tracking-wider mb-3">
              Contact
            </h4>
            <div className="flex items-center gap-3 text-sm">
              <Mail className="w-4 h-4 text-gray-500" />
              <span className="text-gray-300 min-w-0 break-all">{customer.email}</span>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Phone className="w-4 h-4 text-gray-500" />
              <a
                href={`tel:${customer.phone}`}
                className="text-gold hover:text-gold-light transition-colors"
              >
                {customer.phone || '—'}
              </a>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-[#121214]/60 rounded-xl p-4 border border-[#2A2A3A]/60 text-center">
              <p className="text-2xl font-bold text-[#F5F2EA]">{stats?.totalBookings ?? 0}</p>
              <p className="text-xs text-gray-500 mt-1">Total Jobs</p>
            </div>
            <div className="bg-[#121214]/60 rounded-xl p-4 border border-[#2A2A3A]/60 text-center">
              <p className="text-2xl font-bold text-gold">
                {stats?.totalPaid ? formatRupees(stats.totalPaid) : '₹0'}
              </p>
              <p className="text-xs text-gray-500 mt-1">Total Paid</p>
            </div>
          </div>

          {/* Booking History */}
          <div>
            <h4 className="text-xs font-semibold text-gold uppercase tracking-wider mb-3">
              Job History
            </h4>

            {loadingBookings ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-24 bg-white/5 rounded-xl animate-pulse"
                  />
                ))}
              </div>
            ) : bookingsError ? (
              <LoadError subject="customer bookings" retry={() => setReload(value => value + 1)} />
            ) : bookings.length === 0 ? (
              <div className="text-center py-12 text-gray-500 text-sm">
                No jobs yet.
              </div>
            ) : (
              <div className="space-y-3">
                {bookings.map((b) => (
                  <div
                    key={`${b.kind || 'booking'}:${b.id}`}
                    className="bg-[#121214] rounded-xl p-4 border border-[#2A2A3A]/60 hover:border-[#3A3A4A] transition-colors"
                  >
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <span className="text-[#F5F2EA] font-medium text-sm">
                          {b.customLabel || SERVICE_LABELS[b.serviceType] || (SHOOT_LABELS as Record<string, string>)[b.serviceType] || (b.serviceType ? humanize(b.serviceType) : 'Booking')}
                        </span>
                        <span className="font-mono text-[10px] text-gray-500 ml-2">
                          #{shortId(b.id)}
                        </span>
                      </div>
                      <span className={bookingStatusColor(b.status)}>
                        {humanize(b.status)}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-gray-400 mt-2">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {b.eventDate ? formatDate(b.eventDate) : '—'}
                      </span>
                      {b.eventLocation && (
                        <span className="flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3" />
                          {b.eventLocation}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-3 pt-2 border-t border-white/5">
                      <span className="text-xs text-gray-500">
                        {b.assignedPhotographerName || (
                          <span className="italic">Unassigned</span>
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        {b.price && (
                          <span className="text-xs text-gold font-medium">
                            {formatRupees(b.price)}
                          </span>
                        )}
                        <span
                          className={cn(
                            'text-[10px] px-1.5 py-0.5 rounded-full',
                            b.paymentStatus === 'paid'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : b.paymentStatus === 'See payments'
                                ? 'bg-white/10 text-gray-300'
                              : b.paymentStatus === 'requested' || b.advance?.status === 'paid'
                                ? 'bg-amber-500/20 text-amber-400'
                                : 'bg-red-500/20 text-red-400',
                          )}
                        >
                          {paymentLabel(b)}
                        </span>
                      </div>
                    </div>
                    <Link className="mt-3 inline-flex min-h-11 items-center text-sm text-gold underline" href={`/${b.kind === 'wedding' ? 'weddings' : 'bookings'}?open=${encodeURIComponent(b.id)}`}>Open {b.kind === 'wedding' ? 'wedding' : 'booking'}</Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
