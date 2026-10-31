'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import { clientAuth } from '@/lib/firebase-client';
import { LayoutDashboard, CalendarDays, Camera, Users, HardDrive, BarChart3, Heart, LogOut, Menu, Settings, X, Search, Calendar, Plus, CircleHelp, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CommandPalette } from '@/components/CommandPalette';
import StudioGuide from '@/components/studio/StudioGuide';
import { useDialog } from '@/hooks/useDialog';

const groups = [
  { label: 'DAILY WORK', items: [
    { href: '/', label: 'Home', icon: LayoutDashboard },
    { href: '/schedule', label: 'Calendar', icon: CalendarDays },
    { href: '/bookings', label: 'Bookings', icon: Calendar },
    { href: '/weddings', label: 'Weddings', icon: Heart },
  ] },
  { label: 'YOUR STUDIO', items: [
    { href: '/customers', label: 'Customers', icon: Users },
    { href: '/photographers', label: 'Team members', icon: Camera },
    { href: '/operations', label: 'Costs, pay & attendance', icon: BarChart3 },
    { href: '/storage', label: 'Files & equipment', icon: HardDrive },
    { href: '/reports', label: 'Money & reports', icon: BarChart3 },
    { href: '/settings', label: 'Studio settings', icon: Settings },
  ] },
];
export default function DashboardShell({ children, adminEmail }: { children: React.ReactNode; adminEmail: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const navigation = useDialog<HTMLElement>(() => setOpen(false), open);
  const main = useRef<HTMLElement>(null);
  useEffect(() => { main.current?.scrollTo({ top: 0 }); }, [pathname]);
  async function logout() {
    setLoggingOut(true); setLogoutError('');
    try {
      const result = await fetch('/api/auth/logout', { method: 'POST' });
      if (!result.ok) throw new Error('Could not sign out. Please try again.');
      await signOut(clientAuth);
      router.push('/login');
      router.refresh();
    } catch { setLogoutError('Could not sign out. Please try again.'); }
    finally { setLoggingOut(false); }
  }
  function search() { setOpen(false); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true })); }
  return (
    <div className="studio-shell">
      <a href="#studio-content" className="skip-link">Skip to page content</a>
      <CommandPalette />
      {open && <button aria-label="Close navigation" className="studio-scrim lg:hidden" onClick={() => setOpen(false)} />}
      <aside ref={navigation} tabIndex={open ? -1 : undefined} role={open ? 'dialog' : undefined} aria-modal={open ? true : undefined} aria-label={open ? 'Studio navigation' : undefined} className={`studio-sidebar ${open ? 'is-open' : ''}`}>
        <Link href="/" className="studio-brand" onClick={() => setOpen(false)}>
          <span className="studio-monogram">24<span>●</span></span>
          <span><strong>Moments</strong><small>YOUR STUDIO DESK</small></span>
        </Link>
        <button className="sidebar-close lg:hidden" aria-label="Close menu" onClick={() => setOpen(false)}><X size={22} /></button>
        <Link href="/new" className="studio-add" onClick={() => setOpen(false)}><Plus size={20} /> Add a booking</Link>
        <button className="studio-search" onClick={search}><Search size={18} /> Find a customer or job</button>
        <nav aria-label="Main navigation">
          {groups.map(group => <div className="studio-nav-group" key={group.label}>
            <p>{group.label}</p>
            {group.items.map(({ href, label, icon: Icon }) => {
              const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
              return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={`studio-nav-item ${active ? 'active' : ''}`} onClick={() => setOpen(false)}><Icon size={20} /><span>{label}</span>{active && <ChevronRight size={16} />}</Link>;
            })}
          </div>)}
        </nav>
        <div className="studio-sidebar-bottom">
          <button className="studio-help-button" onClick={() => { setHelp(true); setOpen(false); }}><CircleHelp size={21} /><span><strong>Need a little help?</strong><small>See the steps for this page</small></span></button>
          {logoutError && <p role="alert" className="px-3 text-sm text-red-300">{logoutError}</p>}
          <div className="studio-account"><span className="studio-avatar">{adminEmail[0]?.toUpperCase() || 'S'}</span><span><strong>Studio owner</strong><small title={adminEmail}>{adminEmail}</small></span><button disabled={loggingOut} aria-label={loggingOut ? 'Signing out' : 'Sign out'} title="Sign out" onClick={logout}><LogOut size={18} /></button></div>
        </div>
      </aside>
      <main ref={main} className="studio-main" id="studio-content">
        <header className="studio-mobile-header"><button onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={23} /></button><Link href="/">24 Moments</Link><button onClick={() => setHelp(true)} aria-label="Help"><CircleHelp size={23} /></button></header>
        <div className="studio-page">{children}</div>
      </main>
      {help && <StudioGuide pathname={pathname} onClose={() => setHelp(false)} />}
    </div>
  );
}
