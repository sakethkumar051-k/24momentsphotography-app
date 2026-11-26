'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { cn, shortId } from '@/lib/utils';
import { useDialog } from '@/hooks/useDialog';
import {
  Search,
  Heart,
  Calendar,
  Users,
  Camera,
  LayoutDashboard,
  BarChart3,
  HardDrive,
  Plus,
  CornerDownLeft,
  ArrowUp,
  ArrowDown,
  CalendarDays,
  Settings,
} from 'lucide-react';
import { SHOOT_LABELS } from '@/lib/shoot-catalogue';
import { humanize } from '@/lib/labels';

type ResultKind =
  | 'nav'
  | 'wedding'
  | 'booking'
  | 'customer'
  | 'photographer'
  | 'action';

interface Result {
  id: string;
  kind: ResultKind;
  label: string;
  sub?: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: Result[] = [
  { id: 'nav-operations', kind: 'nav', label: 'Costs, pay & attendance', sub: 'Freelancers, salary, travel, leave and project profit', href: '/operations', icon: BarChart3 },
  { id: 'nav-calendar', kind: 'nav', label: 'Calendar', sub: 'Upcoming shoots and functions', href: '/schedule', icon: CalendarDays },
  { id: 'nav-settings', kind: 'nav', label: 'Studio settings', sub: 'Studio details, UPI and advance %', href: '/settings', icon: Settings },
  {
    id: 'nav-dashboard',
    kind: 'nav',
    label: 'Home',
    href: '/',
    icon: LayoutDashboard,
  },
  {
    id: 'nav-weddings',
    kind: 'nav',
    label: 'Weddings',
    href: '/weddings',
    icon: Heart,
  },
  {
    id: 'nav-bookings',
    kind: 'nav',
    label: 'Bookings',
    href: '/bookings',
    icon: Calendar,
  },
  {
    id: 'nav-team',
    kind: 'nav',
    label: 'Team members',
    href: '/photographers',
    icon: Camera,
  },
  {
    id: 'nav-customers',
    kind: 'nav',
    label: 'Customers',
    href: '/customers',
    icon: Users,
  },
  {
    id: 'nav-storage',
    kind: 'nav',
    label: 'Files & equipment',
    href: '/storage',
    icon: HardDrive,
  },
  {
    id: 'nav-reports',
    kind: 'nav',
    label: 'Money & reports',
    href: '/reports',
    icon: BarChart3,
  },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const dialog = useDialog(() => setOpen(false), open);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const router = useRouter();

  // Keyboard shortcut: ⌘K / Ctrl+K to open
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setQ('');
      setResults([]);
      setActive(0);
    }
  }, [open]);

  // Quick actions
  const quickActions = useMemo<Result[]>(
    () => [
      { id: 'action-new-booking', kind: 'action', label: 'Add a booking', sub: 'Customer, date, and venue in three steps', href: '/new', icon: Plus },
      { id: 'action-new-wedding', kind: 'action', label: 'Add a wedding', sub: 'Create a wedding for a couple', href: '/new?kind=wedding', icon: Heart },
      {
        id: 'action-new-photographer',
        kind: 'action',
        label: 'Add team member',
        sub: 'Create a new team lead, photographer, videographer, or editor',
        href: '/photographers',
        icon: Plus,
      },
    ],
    [],
  );

  // Search Firestore as you type
  useEffect(() => {
    if (!open) return;
    if (!q.trim()) {
      setLoading(false);
      setSearchError(false);
      setResults([...NAV_ITEMS, ...quickActions]);
      setActive(0);
      return;
    }
    const needle = q.toLowerCase().trim();
    const tokens = needle.split(/\s+/).filter(Boolean);

    let cancelled = false;
    setLoading(true);
    setSearchError(false);
    setResults([]);

    async function run() {
      try {
        // Client-side filtering on recent data — keeps cost bounded.
        const [weddings, bookings, customers, team] = await Promise.all([
          getDocs(
            query(
              collection(clientDb, 'weddings'),
              orderBy('createdAt', 'desc'),
              limit(100),
            ),
          ),
          getDocs(
            query(
              collection(clientDb, 'bookings'),
              orderBy('createdAt', 'desc'),
              limit(100),
            ),
          ),
          getDocs(
            query(
              collection(clientDb, 'users'),
              where('role', '==', 'customer'),
              orderBy('createdAt', 'desc'),
              limit(100),
            ),
          ),
          getDocs(
            query(
              collection(clientDb, 'users'),
              where('role', 'in', [
                'team_lead',
                'photographer',
                'videographer',
                'editor',
              ]),
              limit(100),
            ),
          ),
        ]);
        if (cancelled) return;

        const match = (haystack: string) => {
          const h = haystack.toLowerCase();
          return tokens.every((t) => h.includes(t));
        };

        const weddingResults: Result[] = weddings.docs
          .map((d) => {
            const data = d.data();
            return {
              id: `w-${d.id}`,
              kind: 'wedding' as const,
              label: `${data.brideName ?? '?'} & ${data.groomName ?? '?'}`,
              sub: `Wedding · #${shortId(d.id)} · ${data.customerName ?? ''}`,
              href: `/weddings?open=${d.id}`,
              icon: Heart,
              _hay: `${data.brideName} ${data.groomName} ${data.customerName} ${data.primaryLocation} ${d.id}`,
            };
          })
          .filter((r) => match((r as unknown as { _hay: string })._hay))
          .slice(0, 5)
          .map(({ _hay, ...r }: Result & { _hay: string }) => {
            void _hay;
            return r as Result;
          });

        const bookingResults: Result[] = bookings.docs
          .map((d) => {
            const data = d.data();
            return {
              id: `b-${d.id}`,
              kind: 'booking' as const,
              label: `${data.customerName ?? 'Booking'} · ${data.customLabel || SHOOT_LABELS[data.serviceType as keyof typeof SHOOT_LABELS] || humanize(data.serviceType)}`,
              sub: `Booking · #${shortId(d.id)}`,
              href: `/bookings?open=${d.id}`,
              icon: Calendar,
              _hay: `${data.customerName} ${data.serviceType} ${data.customerPhone} ${data.eventLocation} ${d.id}`,
            };
          })
          .filter((r) => match((r as unknown as { _hay: string })._hay))
          .slice(0, 5)
          .map(({ _hay, ...r }: Result & { _hay: string }) => {
            void _hay;
            return r as Result;
          });

        const customerResults: Result[] = customers.docs
          .map((d) => {
            const data = d.data();
            return {
              id: `c-${d.id}`,
              kind: 'customer' as const,
              label: data.name ?? 'Customer',
              sub: `Customer · ${data.email ?? ''} · ${data.phone ?? ''}`,
              href: `/customers`,
              icon: Users,
              _hay: `${data.name} ${data.email} ${data.phone}`,
            };
          })
          .filter((r) => match((r as unknown as { _hay: string })._hay))
          .slice(0, 5)
          .map(({ _hay, ...r }: Result & { _hay: string }) => {
            void _hay;
            return r as Result;
          });

        const teamResults: Result[] = team.docs
          .map((d) => {
            const data = d.data();
            return {
              id: `t-${d.id}`,
              kind: 'photographer' as const,
              label: data.name ?? 'Team member',
              sub: `${data.role?.replace('_', ' ') ?? 'Team'} · ${data.email ?? ''}`,
              href: '/photographers',
              icon: Camera,
              _hay: `${data.name} ${data.email} ${data.phone} ${data.role}`,
            };
          })
          .filter((r) => match((r as unknown as { _hay: string })._hay))
          .slice(0, 5)
          .map(({ _hay, ...r }: Result & { _hay: string }) => {
            void _hay;
            return r as Result;
          });

        const navMatches = NAV_ITEMS.filter((n) =>
          match(`${n.label} ${n.href}`),
        );

        setResults([
          ...navMatches,
          ...weddingResults,
          ...bookingResults,
          ...customerResults,
          ...teamResults,
        ]);
        setActive(0);
      } catch (err) {
        console.warn('command palette search failed', err);
        if (!cancelled) { setResults(NAV_ITEMS.filter(n => tokens.every(token => `${n.label} ${n.href}`.toLowerCase().includes(token)))); setSearchError(true); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    // Light debounce
    const t = setTimeout(run, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, open, quickActions, attempt]);

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, Math.max(0, results.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const r = results[active];
      if (r) go(r);
    }
  }

  function go(r: Result) {
    setOpen(false);
    router.push(r.href);
  }

  if (!open) return null;

  const grouped = groupResults(results);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center p-4 pt-24 bg-black/60 backdrop-blur-md"
      onClick={() => setOpen(false)}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Find customers and jobs"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-white/[0.08] bg-[rgba(13,13,20,0.96)] backdrop-blur-2xl shadow-2xl overflow-hidden"
        style={{
          boxShadow:
            '0 30px 80px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.12)',
        }}
      >
        <div className="flex items-center gap-3 px-4 h-14 border-b border-[#2A2A3A]">
          <Search className="w-4 h-4 text-gray-400" />
          <input
            aria-label="Search weddings, bookings, customers and team"
            ref={inputRef}
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search weddings, bookings, customers, team…"
            className="flex-1 bg-transparent text-[#F5F2EA] placeholder:text-gray-500 outline-none text-sm"
          />
          {loading && (
            <div className="w-3 h-3 border-2 border-gold/30 border-t-gold rounded-full animate-spin" />
          )}
          <kbd className="hidden sm:inline-flex items-center gap-1 text-[10px] text-gray-500 bg-white/5 px-2 py-1 rounded border border-white/10">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto py-2">
          {searchError && <div role="alert" className="px-4 py-3 text-sm text-amber-200">Could not search studio records. <button type="button" className="underline" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>}
          {results.length === 0 && !loading && (
            <div className="px-4 py-10 text-center text-sm text-gray-500">
              {q ? 'No matches' : 'Start typing to search…'}
            </div>
          )}
          {grouped.map(([heading, rows]) => (
            <div key={heading}>
              <div className="px-4 pt-3 pb-1 text-[10px] uppercase tracking-widest text-gray-500 font-semibold">
                {heading}
              </div>
              {rows.map((r) => {
                const idx = results.indexOf(r);
                const isActive = idx === active;
                const Icon = r.icon;
                return (
                  <button
                    key={r.id}
                    onClick={() => go(r)}
                    onMouseEnter={() => setActive(idx)}
                    className={cn(
                      'w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors',
                      isActive
                        ? 'bg-gold/10 text-gold'
                        : 'text-gray-200 hover:bg-[#1A1A26]',
                    )}
                  >
                    <Icon
                      className={cn(
                        'w-4 h-4 shrink-0',
                        isActive ? 'text-gold' : 'text-gray-500',
                      )}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm truncate">{r.label}</p>
                      {r.sub && (
                        <p className="text-[11px] text-gray-500 truncate">
                          {r.sub}
                        </p>
                      )}
                    </div>
                    {isActive && (
                      <CornerDownLeft className="w-3 h-3 text-gold" />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="h-10 border-t border-[#2A2A3A] bg-[#17171B] px-4 flex items-center justify-between text-[10px] text-gray-500">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <ArrowUp className="w-3 h-3" />
              <ArrowDown className="w-3 h-3" /> Navigate
            </span>
            <span className="flex items-center gap-1">
              <CornerDownLeft className="w-3 h-3" /> Open
            </span>
          </div>
          <span>⌘K to toggle</span>
        </div>
      </div>
    </div>
  );
}

function groupResults(rows: Result[]): [string, Result[]][] {
  const groups: Record<string, Result[]> = {};
  for (const r of rows) {
    const heading =
      r.kind === 'nav'
        ? 'Navigation'
        : r.kind === 'wedding'
          ? 'Weddings'
          : r.kind === 'booking'
            ? 'Bookings'
            : r.kind === 'customer'
              ? 'Customers'
              : r.kind === 'photographer'
                ? 'Team'
                : 'Actions';
    (groups[heading] ??= []).push(r);
  }
  // Preserve stable ordering
  const order = [
    'Navigation',
    'Weddings',
    'Bookings',
    'Customers',
    'Team',
    'Actions',
  ];
  return order
    .filter((k) => groups[k]?.length)
    .map<[string, Result[]]>((k) => [k, groups[k]]);
}
