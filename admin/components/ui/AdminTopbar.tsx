'use client';
import React from 'react';
import { Search } from 'lucide-react';
import NotificationBell from '@/components/NotificationBell';
const copy: Record<string, [string, string]> = {
  Schedule: ['Calendar', 'Know the date, venue, and team for every shoot.'],
  Dashboard: ['Home', 'Your next step, all in one place.'],
  Bookings: ['Bookings', 'Find a customer. Open their job. Take the next step.'],
  Weddings: ['Weddings', 'Functions, team, prices, and delivery for each couple.'],
  Crew: ['Team members', 'The people who make every moment happen.'],
  Storage: ['Files & equipment', 'Know where your files are and who has your equipment.'],
  Finance: ['Money & reports', 'See what you received and what customers still owe.'],
  Settings: ['Studio settings', 'Your studio details, in one place.'],
  'Studio operations': ['Costs, pay & attendance', 'Freelancer fees, salaries, attendance, leave and profit per job.'],
};
export default function AdminTopbar({ title, sub, actions, onSearchClick }: { title: string; sub?: string; actions?: React.ReactNode; onSearchClick?: () => void }) {
  const content = copy[title];
  return <div className="studio-topbar"><div className="min-w-0 flex-1"><h1>{content?.[0] || title}</h1>{(sub || content) && <p>{sub || content?.[1]}</p>}</div><div className="studio-topbar-actions"><button type="button" className="studio-search-icon" aria-label="Search customers and jobs" onClick={onSearchClick || (() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true })))}><Search size={21} /></button><NotificationBell />{actions}</div></div>;
}
