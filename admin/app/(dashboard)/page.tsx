'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Plus, CalendarDays, ArrowRight, CheckCircle2, Heart, Clock, MapPin, Camera, RefreshCw, HardDrive, Wallet, Users } from 'lucide-react';
import AdminTopbar from '@/components/ui/AdminTopbar';
import ChangeRequestInbox from '@/components/ChangeRequestInbox';
import StudioIntroduction from '@/components/studio/StudioIntroduction';
import { adminGet } from '@/lib/admin-fetch';
import { buildArLedger, groupInstallments, toDate, type LooseInstallment, type LooseJob } from '@/lib/finance-analytics';
import type { BookingStatus, PaymentStatus, ServiceType, WeddingDocument } from '@/types';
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


const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value / 100);
export default function DashboardPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-dashboard-snapshot', 'v3'],
    queryFn: async () => {
      const response = await adminGet('/api/admin/dashboard-snapshot');
      if (!response.ok) throw new Error('Could not load your studio.');
      return await response.json() as { bookings: DashboardBooking[]; weddings: WeddingDocument[]; installments: LooseInstallment[]; events: DashEvent[] };
    }, refetchInterval: 60_000,
  });
  const [range, setRange] = useState<'today' | 'week'>('week');
  const bookings = data?.bookings || [], weddings = data?.weddings || [];
  const now = new Date();
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const end = new Date(now.getTime() + 7 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const closed = ['delivered', 'completed', 'cancelled', 'declined'];
  const active = bookings.filter(b => !closed.includes(b.status)).length + weddings.filter(w => !closed.includes(w.status)).length;
  const ledger = buildArLedger([
    ...bookings.map(b => ({ ...b, kind: 'booking' } as LooseJob)),
    ...weddings.map(w => ({ ...w, kind: 'wedding' } as LooseJob)),
  ], groupInstallments(data?.installments || []));
  const outstanding = ledger.reduce((sum, row) => sum + row.outstandingPaise, 0);
  const tasks = [
    ...bookings.filter(b => b.status === 'pending').map(b => ({ id: `b-${b.id}`, title: b.customerName, detail: 'New booking request', action: 'Review booking', href: `/bookings?open=${b.id}`, tone: 'amber' })),
    ...weddings.filter(w => w.status === 'inquiry').map(w => ({ id: `w-${w.id}`, title: `${w.brideName} & ${w.groomName}`, detail: 'Waiting for a price quote', action: 'Make a quote', href: `/weddings?open=${w.id}`, tone: 'amber' })),
    ...bookings.filter(b => ['confirmed', 'in_progress'].includes(b.status) && !b.assignedPhotographerId).map(b => ({ id: `crew-${b.id}`, title: b.customerName, detail: 'No photographer assigned yet', action: 'Choose team', href: `/bookings?open=${b.id}`, tone: 'blue' })),
    ...bookings.filter(b => !closed.includes(b.status) && b.paymentStatus === 'requested').map(b => ({ id: `pay-${b.id}`, title: b.customerName, detail: 'Payment requested, waiting to receive', action: 'Check payment', href: `/bookings?open=${b.id}`, tone: 'blue' })),
  ];
  const events = [
    ...bookings.filter(b => !['cancelled', 'declined'].includes(b.status)).map(b => ({ id: b.id, name: b.customerName, type: b.serviceType, location: b.eventLocation, date: toDate(b.eventDate), href: `/bookings?open=${b.id}`, team: b.assignedPhotographerName || 'Choose a photographer' })),
    ...(data?.events || []).filter(e => e.status !== 'cancelled').map(e => ({ id: `event-${e.weddingId}-${e.id}`, name: weddings.find(w => w.id === e.weddingId)?.customerName || e.customLabel || 'Wedding function', type: e.customLabel || e.eventType || 'Wedding', location: e.location, date: toDate(e.eventDate), href: `/weddings?open=${e.weddingId}`, team: [...(e.brideSide?.photographerIds || []), ...(e.groomSide?.photographerIds || [])].length ? 'Team assigned' : 'Check event team' })),
  ].filter(e => { const day = e.date?.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); return day && day >= today && (range === 'today' ? day === today : day <= end); }).sort((a, b) => a.date!.getTime() - b.date!.getTime());
  return <div className="studio-home">
    <AdminTopbar title="Home" sub="A little clarity. A great day ahead." actions={<span className="studio-date">{now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })}</span>} />
    <div className="studio-content-wrap">
      <StudioIntroduction />
      <section className="studio-welcome"><div><span className="studio-kicker">LET’S MAKE TODAY SIMPLE</span><h2>Your studio.<br /><em>Everything in hand.</em></h2><p>Add a job, check your team, or finish one small task.<br className="hidden sm:block" /> Start with what you need to do.</p></div><div className="studio-welcome-art" aria-hidden="true"><div className="studio-art-frame"><Camera size={44} strokeWidth={1.2} /><span>Make room for<br />the moments.</span></div><div className="studio-art-dot" /></div></section>
      <div className="studio-quick-grid">
        {[{ href: '/new', title: 'New enquiry', sub: 'Customer, date, and place', icon: Plus, primary: true }, { href: '/schedule', title: 'Check the calendar', sub: 'See upcoming work', icon: CalendarDays }, { href: '/weddings', title: 'Wedding & quote', sub: 'Functions, team, and delivery', icon: Heart }, { href: '/operations', title: 'Costs & team payments', sub: 'Freelancers, salaries and profit', icon: Wallet }, { href: '/storage', title: 'Disks & folders', sub: 'Find files and check GB usage', icon: HardDrive }, { href: '/photographers', title: 'Manage your team', sub: 'People, roles and assignments', icon: Users }].map(({ href, title, sub, icon: Icon, primary }) => <Link key={href} href={href} className={`studio-quick-card ${primary ? 'primary' : ''}`}><span className="studio-quick-icon"><Icon size={24} /></span><strong>{title}</strong><small>{sub}</small><ArrowRight size={19} className="studio-quick-arrow" /></Link>)}
      </div>
      {isError ? <div className="studio-error" role="alert">We couldn’t load your studio. Your information is still saved.<button onClick={() => refetch()}><RefreshCw size={16} /> Try again</button></div> : isLoading ? <div className="studio-loading" role="status">Loading your studio…</div> : <>
        <div className="studio-summary"><div><span className="studio-summary-dot" /><strong>{active}</strong><span>open jobs</span></div><div><Clock size={18} /><strong>{tasks.length}</strong><span>things to check</span></div><Link href="/reports"><strong>{money(outstanding)}</strong><span>balance to collect</span><ArrowRight size={17} /></Link></div>
        <div className="studio-home-columns">
          <section className="studio-section"><div className="studio-section-heading"><div><span className="studio-kicker">ONE STEP AT A TIME</span><h2>What needs doing</h2></div><span className="studio-count">{tasks.length}</span></div><p className="studio-section-intro">Open a job. We’ll help you take it from there.</p>{tasks.length ? <div className="studio-task-list">{tasks.slice(0, 8).map(task => <Link key={task.id} href={task.href} className="studio-task"><span className={`studio-task-mark ${task.tone}`}><Clock size={20} /></span><span><strong>{task.title}</strong><small>{task.detail}</small></span><span className="studio-task-action">{task.action}<ArrowRight size={16} /></span></Link>)}{tasks.length > 8 && <p className="studio-muted p-4">Showing the first 8 items. Open Bookings or Weddings to see all jobs.</p>}</div> : <div className="studio-empty"><CheckCircle2 size={34} /><h3>You’re all caught up</h3><p>No booking requests, quotes, or team assignments waiting here.</p></div>}</section>
          <section className="studio-section"><div className="studio-section-heading"><div><span className="studio-kicker">COMING UP</span><h2>Your next shoots</h2></div><Link href="/schedule" aria-label="Open full calendar"><ArrowRight size={22} /></Link></div><div className="studio-segment" aria-label="Schedule range">{(['today', 'week'] as const).map(item => <button key={item} aria-pressed={range === item} onClick={() => setRange(item)}>{item === 'today' ? 'Today' : 'Next 7 days'}</button>)}</div>{events.length ? events.slice(0, 5).map(event => <Link href={event.href} key={event.id} className="studio-event"><div className="studio-event-date"><strong>{event.date!.toLocaleDateString('en-IN', { day: 'numeric', timeZone: 'Asia/Kolkata' })}</strong><small>{event.date!.toLocaleDateString('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' })}</small></div><div><strong>{event.name}</strong><small className="capitalize">{event.type}</small><p><MapPin size={14} />{event.location || 'Location to be added'}</p><p><Camera size={14} />{event.team}</p></div><ArrowRight size={17} /></Link>) : <div className="studio-empty"><CalendarDays size={32} /><h3>A little breathing room</h3><p>No shoots scheduled {range === 'today' ? 'today' : 'in the next 7 days'}.</p><Link href="/new">Add a booking <ArrowRight size={16} /></Link></div>}</section>
        </div>
        <div className="mt-6"><ChangeRequestInbox /></div>
        <div className="studio-footer-note"><CheckCircle2 size={17} />Your task list and calendar update automatically from saved jobs.</div>
      </>}
    </div>
  </div>;
}
