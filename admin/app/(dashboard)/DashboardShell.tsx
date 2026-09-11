'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import { clientAuth } from '@/lib/firebase-client';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard,
  Calendar,
  CalendarDays,
  Camera,
  Users,
  HardDrive,
  BarChart3,
  Heart,
  LogOut,
  Menu,
  Package,
  Settings,
  X,
  Search as SearchIcon,
} from 'lucide-react';
import { useState } from 'react';
import { CommandPalette } from '@/components/CommandPalette';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/schedule', label: 'Schedule', icon: CalendarDays },
  { href: '/weddings', label: 'Weddings', icon: Heart },
  { href: '/bookings', label: 'Bookings', icon: Calendar },
  { href: '/photographers', label: 'Crew', icon: Camera },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/packages', label: 'Packages', icon: Package },
  { href: '/storage', label: 'Storage', icon: HardDrive },
  { href: '/reports', label: 'Finance', icon: BarChart3 },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export default function DashboardShell({
  children,
  adminEmail,
}: {
  children: React.ReactNode;
  adminEmail: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  function isActive(href: string) {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  }

  async function handleLogout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    await signOut(clientAuth);
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="flex h-screen overflow-hidden relative">
      {/* Ambient gradients */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'radial-gradient(800px 400px at 90% -5%, rgba(201,168,76,0.07), transparent 50%),' +
            'radial-gradient(600px 300px at -10% 110%, rgba(139,92,246,0.04), transparent 50%),' +
            '#060608',
        }}
      />

      <CommandPalette />

      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed lg:static inset-y-0 left-0 z-50 w-[224px] flex flex-col',
          'bg-[#0d0d0f] border-r border-white/[0.06]',
          'transform transition-transform duration-300 lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {/* Logo */}
        <div className="flex items-center gap-[10px] px-5 py-[20px] border-b border-white/[0.06]">
          <div
            className="flex items-center justify-center w-7 h-7 rounded-lg font-serif font-semibold text-[14px]"
            style={{
              background: 'linear-gradient(135deg, #C9A84C, #8a6a26)',
              color: '#1a1408',
            }}
          >
            24
          </div>
          <div className="flex-1">
            <div className="font-serif text-[14px] font-semibold leading-none text-[#F5F2EA]">
              Moments
            </div>
            <div className="text-[9.5px] uppercase tracking-[0.4px] text-[#8A8A95] mt-[2px]">
              Admin
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="ml-auto lg:hidden text-gray-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick search trigger */}
        <button
          onClick={() => {
            const event = new KeyboardEvent('keydown', {
              key: 'k',
              metaKey: true,
              ctrlKey: true,
              bubbles: true,
            });
            window.dispatchEvent(event);
          }}
          className="mx-3 mt-3 flex items-center gap-2 h-9 px-3 rounded-lg bg-white/[0.03] border border-white/[0.06] text-xs text-[#8A8A95] hover:text-white hover:border-gold/30 transition-colors"
        >
          <SearchIcon className="w-3.5 h-3.5" />
          <span className="flex-1 text-left">Search…</span>
          <kbd className="hidden sm:inline-flex text-[9px] bg-white/[0.04] px-1.5 py-0.5 rounded border border-white/10 text-[#8A8A95]">
            ⌘K
          </kbd>
        </button>

        {/* Navigation */}
        <nav className="flex-1 py-4 px-3 overflow-y-auto">
          <div className="px-[10px] pb-[6px] pt-[10px] text-[9.5px] font-semibold uppercase tracking-[0.6px] text-[#55555F]">
            Workspace
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'group flex items-center gap-[11px] px-[10px] py-[8px] rounded-lg mb-px text-[12.5px] transition-colors duration-150',
                  active
                    ? 'text-gold bg-[rgba(201,168,76,0.10)] border border-[rgba(201,168,76,0.16)] font-medium'
                    : 'text-[#8A8A95] hover:text-white hover:bg-white/[0.03] border border-transparent',
                )}
              >
                <Icon
                  className={cn(
                    'w-[15px] h-[15px] shrink-0',
                    active ? 'text-gold' : 'text-[#55555F] group-hover:text-gray-300',
                  )}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* User card at bottom */}
        <div className="p-3 border-t border-white/[0.06]">
          {adminEmail && (
            <div className="flex items-center gap-[10px] p-[10px] rounded-[10px] bg-white/[0.02] border border-white/[0.06]">
              <div
                className="flex items-center justify-center w-[30px] h-[30px] rounded-full text-[11px] font-bold text-white shrink-0"
                style={{ background: '#7A6428' }}
              >
                {(adminEmail[0] ?? 'A').toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[12px] font-medium leading-[1.1] text-[#F5F2EA] truncate" title={adminEmail}>
                  {adminEmail.split('@')[0]}
                </div>
                <div className="text-[10px] text-[#8A8A95] mt-[2px]">Studio admin</div>
              </div>
              <button
                onClick={handleLogout}
                className="text-[#8A8A95] hover:text-red-400 shrink-0 p-1"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="w-[13px] h-[13px]" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main content — no padding here; pages render their own AdminTopbar + content */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* Mobile burger (only shows when sidebar is hidden on small screens) */}
        <header className="flex items-center gap-4 px-5 h-12 border-b border-white/[0.06] bg-[#0d0d0f] shrink-0 lg:hidden">
          <button
            onClick={() => setSidebarOpen(true)}
            className="text-gray-400 hover:text-white"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}
