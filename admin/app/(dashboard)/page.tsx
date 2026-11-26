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
import { studioTasks } from '@/lib/studio-tasks';
import { EVENT_LABELS, SHOOT_LABELS } from '@/lib/shoot-catalogue';
import { humanize } from '@/lib/labels';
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
  quotation?: { totalAmount?: number | null; status?: string | null } | null;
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


const money = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: value % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(value / 100);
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
  const closed = ['delivered', 'cancelled', 'declined'];
  const active = bookings.filter(b => !closed.includes(b.status)).length + weddings.filter(w => !closed.includes(w.status)).length;
  const ledger = buildArLedger([
    ...bookings.map(b => ({ ...b, kind: 'booking' } as LooseJob)),
    ...weddings.map(w => ({ ...w, kind: 'wedding' } as LooseJob)),
  ], groupInstallments(data?.installments || []));
  const outstanding = ledger.reduce((sum, row) => sum + row.outstandingPaise, 0);
  const tasks = studioTasks(bookings, weddings, data?.events || []);
  const actionCount = tasks.filter(task => task.tone !== 'wait').length;
  const events = [
    ...bookings.filter(b => !['cancelled', 'declined'].includes(b.status)).map(b => ({ id: b.id, name: b.customerName, type: SHOOT_LABELS[b.serviceType as keyof typeof SHOOT_LABELS] || humanize(b.serviceType), location: b.eventLocation, date: toDate(b.eventDate), href: `/bookings?open=${b.id}`, team: b.assignedPhotographerName || 'No photographer yet' })),
    ...(data?.events || []).filter(e => e.status !== 'cancelled').map(e => ({ id: `event-${e.weddingId}-${e.id}`, name: weddings.find(w => w.id === e.weddingId)?.customerName || e.customLabel || 'Wedding function', type: e.customLabel || EVENT_LABELS[e.eventType as keyof typeof EVENT_LABELS] || (e.eventType ? humanize(e.eventType) : 'Wedding'), location: e.location, date: toDate(e.eventDate), href: `/weddings?open=${e.weddingId}`, team: [...(e.brideSide?.photographerIds || []), ...(e.groomSide?.photographerIds || [])].length ? 'Team assigned' : 'Check event team' })),
  ].filter(e => { const day = e.date?.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); return day && day >= today && (range === 'today' ? day === today : day <= end); }).sort((a, b) => a.date!.getTime() - b.date!.getTime());
  return <div className="studio-home">
    <AdminTopbar title="Home" sub="Start with the list below — it shows the next step for every open job." actions={<span className="studio-date">{now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })}</span>} />
    <div className="studio-content-wrap">
      <StudioIntroduction />
      {isError ? <div className="studio-error" role="alert">We couldn’t load your studio. Your information is still saved.<button onClick={() => refetch()}><RefreshCw size={16} /> Try again</button></div> : isLoading ? <div className="studio-loading" role="status">Loading your studio…</div> : <>
        <div className="studio-summary"><div><span className="studio-summary-dot" /><strong>{active}</strong><span>open jobs</span></div><div><Clock size={18} /><strong>{actionCount}</strong><span>need your action</span></div><Link href="/reports"><strong>{money(outstanding)}</strong><span>balance to collect</span><ArrowRight size={17} /></Link></div>
        <div className="mb-6"><ChangeRequestInbox /></div>
        <div className="studio-home-columns">
          <section className="studio-section"><div className="studio-section-heading"><div><span className="studio-kicker">ONE STEP AT A TIME</span><h2>What needs doing</h2></div><span className="studio-count">{actionCount}</span></div><p className="studio-section-intro">Each open job shows its one next step. Grey items are waiting on the customer.</p>{tasks.length ? <div className="studio-task-list">{tasks.slice(0, 12).map(task => <Link key={task.id} href={task.href} className="studio-task"><span className={`studio-task-mark ${task.tone}`}><Clock size={20} /></span><span><strong>{task.title}</strong><small>{task.detail}</small></span><span className="studio-task-action">{task.action}<ArrowRight size={16} /></span></Link>)}{tasks.length > 12 && <p className="studio-muted p-4">Showing the first 12 items. Open Bookings or Weddings to see all jobs.</p>}</div> : <div className="studio-empty"><CheckCircle2 size={34} /><h3>You’re all caught up</h3><p>No quotes, payments, team choices or deliveries are waiting on you.</p></div>}</section>
          <section className="studio-section"><div className="studio-section-heading"><div><span className="studio-kicker">COMING UP</span><h2>Your next shoots</h2></div><Link href="/schedule" aria-label="Open full calendar"><ArrowRight size={22} /></Link></div><div className="studio-segment" aria-label="Schedule range">{(['today', 'week'] as const).map(item => <button key={item} aria-pressed={range === item} onClick={() => setRange(item)}>{item === 'today' ? 'Today' : 'Next 7 days'}</button>)}</div>{events.length ? events.slice(0, 5).map(event => <Link href={event.href} key={event.id} className="studio-event"><div className="studio-event-date"><strong>{event.date!.toLocaleDateString('en-IN', { day: 'numeric', timeZone: 'Asia/Kolkata' })}</strong><small>{event.date!.toLocaleDateString('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' })}</small></div><div><strong>{event.name}</strong><small>{event.type}</small><p><MapPin size={14} />{event.location || 'Location to be added'}</p><p><Camera size={14} />{event.team}</p></div><ArrowRight size={17} /></Link>) : <div className="studio-empty"><CalendarDays size={32} /><h3>A little breathing room</h3><p>No shoots scheduled {range === 'today' ? 'today' : 'in the next 7 days'}.</p><Link href="/new">Add a booking <ArrowRight size={16} /></Link></div>}</section>
        </div>
        <h2 className="studio-kicker mt-8 mb-3">SHORTCUTS</h2>
        <div className="studio-quick-grid">
        {[{ href: '/new', title: 'New enquiry', sub: 'Customer, date, and place', icon: Plus, primary: true }, { href: '/schedule', title: 'Check the calendar', sub: 'See upcoming work', icon: CalendarDays }, { href: '/weddings', title: 'Wedding & quote', sub: 'Functions, team, and delivery', icon: Heart }, { href: '/operations', title: 'Costs & team payments', sub: 'Freelancers, salaries and profit', icon: Wallet }, { href: '/storage', title: 'Disks & folders', sub: 'Find files and check GB usage', icon: HardDrive }, { href: '/photographers', title: 'Manage your team', sub: 'People, roles and assignments', icon: Users }].map(({ href, title, sub, icon: Icon, primary }) => <Link key={href} href={href} className={`studio-quick-card ${primary ? 'primary' : ''}`}><span className="studio-quick-icon"><Icon size={24} /></span><strong>{title}</strong><small>{sub}</small><ArrowRight size={19} className="studio-quick-arrow" /></Link>)}
        </div>
        <div className="studio-footer-note"><CheckCircle2 size={17} />Your task list and calendar update automatically from saved jobs.</div>
      </>}
    </div>
  </div>;
}
