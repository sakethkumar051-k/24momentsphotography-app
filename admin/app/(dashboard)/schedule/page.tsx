'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { adminGet } from '@/lib/admin-fetch';
import { humanize } from '@/lib/labels';
import AdminTopbar from '@/components/ui/AdminTopbar';
import { Panel, PanelHeader } from '@/components/ui/AdminPanel';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Loader2,
  UserX,
} from 'lucide-react';

/** A single thing the studio has to shoot on a given day. */
interface Job {
  id: string;
  dayKey: string;
  date: Date;
  title: string;
  subtitle: string;
  time: string;
  kind: 'wedding' | 'booking';
  href: string;
  /** Distinct job identity used for double-booking checks. */
  parentId: string;
  /** Someone is on the job's own roster (booking photographer or function side team). */
  rostered: boolean;
}

interface CrewDay {
  uid: string;
  name: string;
  dayKey: string;
  /** Distinct jobs this person is booked on that day. */
  jobs: Array<{ parentId: string; label: string }>;
}

function dayKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

function toDate(ts: unknown): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return Number.isNaN(ts.getTime()) ? null : ts;
  if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof ts === 'object') {
    const o = ts as { toDate?: () => Date; seconds?: number; _seconds?: number };
    if (typeof o.toDate === 'function') {
      try {
        const d = o.toDate();
        return Number.isNaN(d.getTime()) ? null : d;
      } catch {
        /* fall through */
      }
    }
    const seconds = o.seconds ?? o._seconds;
    if (typeof seconds === 'number') return new Date(seconds * 1000);
  }
  return null;
}

const EVENT_LABELS: Record<string, string> = {
  haldi: 'Haldi',
  mehendi: 'Mehendi',
  sangeet: 'Sangeet',
  engagement: 'Engagement',
  wedding: 'Wedding',
  reception: 'Reception',
  other: 'Function',
};

function useSchedule(monthStart: Date, monthEnd: Date) {
  return useQuery({
    queryKey: ['schedule', monthStart.toISOString()],
    queryFn: async () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const horizonEnd = new Date(today);
      horizonEnd.setDate(horizonEnd.getDate() + 60);
      horizonEnd.setHours(23, 59, 59, 999);

      const res = await adminGet('/api/admin/schedule');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ||
            `Failed to load schedule (${res.status})`,
        );
      }
      const json = (await res.json()) as {
        bookings?: Array<Record<string, unknown> & { id: string }>;
        events?: Array<Record<string, unknown> & { id: string; weddingId?: string }>;
        assignments?: Array<Record<string, unknown> & { id: string }>;
      };

      const jobs: Job[] = [];

      for (const raw of json.events ?? []) {
        const date = toDate(raw.eventDate);
        if (!date) continue;
        const weddingId = String(raw.weddingId ?? '');
        const couple =
          raw.brideName && raw.groomName
            ? `${raw.brideName} & ${raw.groomName}`
            : 'Wedding';
        jobs.push({
          id: raw.id,
          dayKey: dayKeyOf(date),
          date,
          title:
            (raw.customLabel as string) ||
            EVENT_LABELS[raw.eventType as string] ||
            'Function',
          subtitle: couple,
          time: (raw.startTime as string) ?? '',
          kind: 'wedding',
          href: `/weddings?open=${weddingId}`,
          parentId: `${weddingId}__${raw.id}`,
          rostered: [raw.brideSide, raw.groomSide].some((side) => {
            const s = side as { teamLeadId?: string; photographerIds?: string[]; videographerIds?: string[] } | undefined;
            return Boolean(s?.teamLeadId || s?.photographerIds?.length || s?.videographerIds?.length);
          }),
        });
      }

      for (const raw of json.bookings ?? []) {
        const date = toDate(raw.eventDate);
        if (!date) continue;
        const status = raw.status as string;
        if (status === 'declined' || status === 'cancelled') continue;
        jobs.push({
          id: raw.id,
          dayKey: dayKeyOf(date),
          date,
          title: (raw.customLabel as string) || humanize(raw.serviceType ?? 'Shoot'),
          subtitle: (raw.customerName as string) ?? 'Customer',
          time: (() => {
            const start = raw.startTime as string | undefined;
            if (start) return start;
            if (raw.eventTimeSet === false) return '';
            return `${String(date.getHours()).padStart(2, '0')}:${String(
              date.getMinutes(),
            ).padStart(2, '0')}`;
          })(),
          kind: 'booking',
          href: `/bookings?open=${raw.id}`,
          parentId: raw.id,
          rostered: Boolean(raw.assignedPhotographerId),
        });
      }

      jobs.sort(
        (a, b) => a.date.getTime() - b.date.getTime() || a.time.localeCompare(b.time),
      );

      const monthStartMs = monthStart.getTime();
      const monthEndMs = monthEnd.getTime();
      const todayMs = today.getTime();
      const horizonMs = horizonEnd.getTime();
      const monthJobs = jobs.filter(
        (j) => j.date.getTime() >= monthStartMs && j.date.getTime() <= monthEndMs,
      );
      const upcoming = jobs
        .filter((j) => j.date.getTime() >= todayMs && j.date.getTime() <= horizonMs)
        .slice(0, 14);

      // Prefer the live job name over the label stored on old assignments.
      const jobNames = new Map(jobs.map((j) => [j.parentId, `${j.title} · ${j.subtitle}`]));
      const crewMap = new Map<string, CrewDay>();
      for (const raw of json.assignments ?? []) {
        const date = toDate(raw.workDate);
        if (!date) continue;
        if (raw.status === 'blocked') continue;
        const uid = raw.assigneeUid as string;
        if (!uid) continue;
        const dayKey = dayKeyOf(date);
        const key = `${uid}__${dayKey}`;
        const entry = crewMap.get(key) ?? {
          uid,
          name: (raw.assigneeName as string) ?? 'Crew',
          dayKey,
          jobs: [],
        };
        const parentId = (raw.parentId as string) ?? raw.id;
        if (!entry.jobs.some((j) => j.parentId === parentId)) {
          entry.jobs.push({
            parentId,
            label: jobNames.get(parentId) ?? cleanStoredLabel((raw.parentLabel as string) ?? (raw.title as string)),
          });
        }
        crewMap.set(key, entry);
      }

      return { jobs: monthJobs, upcoming, crewDays: Array.from(crewMap.values()) };
    },
  });
}

/** Older assignments stored labels like "undefined & undefined · wedding · ". */
function cleanStoredLabel(label: string | undefined): string {
  const parts = (label ?? '').split('·').map((part) => part.trim()).filter((part) => part && !/^undefined( & undefined)?$/.test(part));
  return parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1).replace(/_/g, ' ')).join(' · ') || 'Job';
}

export default function SchedulePage() {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const monthStart = useMemo(
    () => new Date(cursor.getFullYear(), cursor.getMonth(), 1, 0, 0, 0),
    [cursor],
  );
  const monthEnd = useMemo(
    () => new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59),
    [cursor],
  );

  const { data, isLoading, isError } = useSchedule(monthStart, monthEnd);

  const jobsByDay = useMemo(() => {
    const map = new Map<string, Job[]>();
    for (const j of data?.jobs ?? []) {
      map.set(j.dayKey, [...(map.get(j.dayKey) ?? []), j]);
    }
    return map;
  }, [data]);

  /** Crew booked on more than one job on the same day. */
  const conflicts = useMemo(
    () => (data?.crewDays ?? []).filter((c) => c.jobs.length > 1),
    [data],
  );

  /** Days that have work but nobody assigned at all. */
  const unstaffed = useMemo(() => {
    const staffedParents = new Set<string>(
      (data?.crewDays ?? []).flatMap((c) =>
        c.jobs.map((j: { parentId: string }) => j.parentId),
      ),
    );
    return (data?.jobs ?? []).filter((j) => !j.rostered && !staffedParents.has(j.parentId));
  }, [data]);

  const conflictDays = useMemo(
    () => new Set(conflicts.map((c) => c.dayKey)),
    [conflicts],
  );
  const unstaffedDays = useMemo(
    () => new Set(unstaffed.map((j) => j.dayKey)),
    [unstaffed],
  );

  // Calendar grid, Monday-first, padded to whole weeks.
  const cells = useMemo(() => {
    const first = monthStart.getDay(); // 0 = Sunday
    const lead = (first + 6) % 7;
    const daysInMonth = monthEnd.getDate();
    const out: Array<Date | null> = Array(lead).fill(null);
    for (let d = 1; d <= daysInMonth; d++) {
      out.push(new Date(cursor.getFullYear(), cursor.getMonth(), d));
    }
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [monthStart, monthEnd, cursor]);

  const todayKey = dayKeyOf(new Date());
  const monthLabel = cursor.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <>
      <AdminTopbar
        title="Schedule"
        sub={
          isLoading
            ? 'Loading shoots…'
            : `${data?.jobs.length ?? 0} this month · ${data?.upcoming.length ?? 0} upcoming`
        }
      />

      <div className="p-6 space-y-5">
        {isError && (
          <p className="text-sm text-red-400">
            Could not load the full calendar. Showing whatever could be read.
          </p>
        )}

        {(data?.upcoming.length ?? 0) > 0 && (
          <Panel>
            <PanelHeader
              title="Upcoming shoots"
              sub="Next 60 days — jump months if the grid looks empty"
            />
            <div className="p-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {data!.upcoming.map((j) => (
                <Link
                  key={j.parentId}
                  href={j.href}
                  className="rounded-lg px-3 py-2 hover:brightness-125"
                  style={{
                    background:
                      j.kind === 'wedding'
                        ? 'rgba(201,168,76,0.12)'
                        : 'rgba(90,140,220,0.12)',
                  }}
                >
                  <p className="text-[11px] text-[#A1A1AC]">
                    {j.date.toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                    })}
                    {j.time ? ` · ${j.time}` : ''}
                  </p>
                  <p className="text-[13px] text-[#F5F2EA] truncate capitalize">
                    {j.title}
                  </p>
                  <p className="text-[11px] text-[#A1A1AC] truncate">
                    {j.subtitle}
                  </p>
                </Link>
              ))}
            </div>
          </Panel>
        )}

        {/* Warnings first — this is the reason to open this page */}
        {(conflicts.length > 0 || unstaffed.length > 0) && (
          <div className="grid grid-cols-2 gap-4">
            <Panel>
              <PanelHeader
                title="Same person, two places"
                sub="Fix these before the day arrives"
              />
              <div className="p-4 space-y-2">
                {conflicts.length === 0 ? (
                  <p className="text-sm text-gray-500">
                    No clashes. Everyone is on one job per day.
                  </p>
                ) : (
                  conflicts.map((c) => (
                    <div
                      key={`${c.uid}-${c.dayKey}`}
                      className="flex items-start gap-2.5 rounded-lg p-3"
                      style={{
                        background: 'rgba(220,80,80,0.08)',
                        border: '1px solid rgba(220,80,80,0.22)',
                      }}
                    >
                      <AlertTriangle className="w-4 h-4 mt-0.5 text-red-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[13px] text-gray-100">
                          {c.name} is booked on {c.jobs.length} shoots on{' '}
                          {(() => {
                            const [y, m, d] = c.dayKey.split('-').map(Number);
                            return new Date(y, m - 1, d).toLocaleDateString(
                              'en-IN',
                              { day: 'numeric', month: 'short' },
                            );
                          })()}
                        </p>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {c.jobs.map((j: { label: string }) => j.label).join('  |  ')}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title="Nobody assigned yet"
                sub="Shoots with no crew on the roster"
              />
              <div className="p-4 space-y-2">
                {unstaffed.length === 0 ? (
                  <p className="text-sm text-gray-500">
                    Every shoot this month has crew assigned.
                  </p>
                ) : (
                  unstaffed.slice(0, 6).map((j) => (
                    <Link
                      key={j.parentId}
                      href={j.href}
                      className="flex items-start gap-2.5 rounded-lg p-3 hover:bg-white/[0.03]"
                      style={{
                        background: 'rgba(201,168,76,0.06)',
                        border: '1px solid rgba(201,168,76,0.18)',
                      }}
                    >
                      <UserX className="w-4 h-4 mt-0.5 text-amber-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-[13px] text-gray-100 capitalize">
                          {j.title} — {j.subtitle}
                        </p>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {j.date.toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                          })}
                          {j.time ? ` at ${j.time}` : ''}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
                {unstaffed.length > 6 && (
                  <p className="text-[11px] text-gray-500">
                    and {unstaffed.length - 6} more
                  </p>
                )}
              </div>
            </Panel>
          </div>
        )}

        <Panel>
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/5">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-[#C9A84C]" />
              <h2 className="text-[15px] text-gray-100">{monthLabel}</h2>
              {isLoading && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-500" />
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() =>
                  setCursor(
                    new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1),
                  )
                }
                className="p-2 rounded-md hover:bg-white/5 text-gray-400"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  const n = new Date();
                  setCursor(new Date(n.getFullYear(), n.getMonth(), 1));
                }}
                className="px-2.5 py-1.5 rounded-md hover:bg-white/5 text-[11.5px] text-gray-300"
              >
                Today
              </button>
              <button
                onClick={() =>
                  setCursor(
                    new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1),
                  )
                }
                className="p-2 rounded-md hover:bg-white/5 text-gray-400"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-white/5">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div
                key={d}
                className="px-3 py-2 text-[10px] uppercase tracking-wider text-gray-500"
              >
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7">
            {cells.map((date, i) => {
              if (!date) {
                return (
                  <div
                    key={`pad-${i}`}
                    className="min-h-[108px] border-r border-b border-white/5"
                    style={{ background: 'rgba(255,255,255,0.01)' }}
                  />
                );
              }
              const key = dayKeyOf(date);
              const dayJobs = jobsByDay.get(key) ?? [];
              const hasConflict = conflictDays.has(key);
              const needsCrew = unstaffedDays.has(key);
              return (
                <div
                  key={key}
                  className="min-h-[108px] border-r border-b border-white/5 p-2"
                  style={{
                    background: hasConflict
                      ? 'rgba(220,80,80,0.05)'
                      : undefined,
                  }}
                >
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <span
                      className="text-[11.5px] tabular-nums"
                      style={{
                        color: key === todayKey ? '#C9A84C' : '#A1A1AC',
                        fontWeight: key === todayKey ? 600 : 400,
                      }}
                    >
                      {date.getDate()}
                    </span>
                    {hasConflict && (
                      <AlertTriangle className="w-3 h-3 text-red-400" />
                    )}
                    {!hasConflict && needsCrew && (
                      <UserX className="w-3 h-3 text-amber-400" />
                    )}
                  </div>
                  <div className="space-y-1">
                    {dayJobs.slice(0, 3).map((j) => (
                      <Link
                        key={j.parentId}
                        href={j.href}
                        className="block rounded px-1.5 py-1 hover:brightness-125"
                        style={{
                          background:
                            j.kind === 'wedding'
                              ? 'rgba(201,168,76,0.12)'
                              : 'rgba(90,140,220,0.12)',
                        }}
                      >
                        <p
                          className="text-[10.5px] truncate capitalize"
                          style={{
                            color: j.kind === 'wedding' ? '#C9A84C' : '#8DB7EE',
                          }}
                        >
                          {j.time ? `${j.time} · ` : ''}
                          {j.title}
                        </p>
                        <p className="text-[9.5px] truncate text-gray-500">
                          {j.subtitle}
                        </p>
                      </Link>
                    ))}
                    {dayJobs.length > 3 && (
                      <p className="text-[9.5px] text-gray-500 px-1.5">
                        +{dayJobs.length - 3} more
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {!isLoading && (data?.jobs.length ?? 0) === 0 && (
          <p className="text-sm text-gray-500 text-center py-4">
            Nothing booked in {monthLabel}.
          </p>
        )}
      </div>
    </>
  );
}
