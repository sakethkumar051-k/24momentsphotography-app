'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  collection,
  onSnapshot,
  query,
  where,
  Timestamp,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { callFn } from '@/lib/call-fn';
import { humanize } from '@/lib/labels';
import { Panel, PanelHeader } from '@/components/ui/AdminPanel';
import {
  CalendarClock,
  Check,
  Loader2,
  Phone,
  X,
  XCircle,
} from 'lucide-react';

interface ChangeRequest {
  id: string;
  parentType: 'booking' | 'wedding';
  parentId: string;
  parentLabel: string;
  customerName: string;
  customerPhone: string;
  kind: 'reschedule' | 'cancel';
  preferredDate: Timestamp | null;
  reason: string;
}

function fmt(ts: Timestamp | null): string {
  if (!ts?.toDate) return '—';
  return ts.toDate().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function isoDay(ts: Timestamp | null): string {
  if (!ts?.toDate) return '';
  const d = ts.toDate();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

/**
 * Open date-change and cancellation asks. Sits on the dashboard because a
 * request that nobody sees is worse than no request feature at all — the couple
 * believes the studio knows.
 */
export default function ChangeRequestInbox() {
  const [requests, setRequests] = useState<ChangeRequest[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dates, setDates] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setLoadError(false);
    const unsub = onSnapshot(
      query(
        collection(clientDb, 'changeRequests'),
        where('status', '==', 'open'),
      ),
      (snap) => {
        const rows = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() }) as ChangeRequest,
        );
        setRequests(rows);
        setDates((prev) => {
          const next = { ...prev };
          for (const r of rows) {
            if (next[r.id] === undefined) next[r.id] = isoDay(r.preferredDate);
          }
          return next;
        });
      },
      () => setLoadError(true),
    );
    return () => unsub();
  }, [attempt]);

  if (loadError) return <div role="alert" className="rounded-xl border border-amber-500/30 p-4 text-sm text-amber-200">Could not load customer change requests. <button type="button" className="underline" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>;
  if (requests.length === 0) return null;

  async function resolve(
    req: ChangeRequest,
    outcome: 'approved' | 'declined',
  ) {
    if (outcome === 'approved' && req.kind === 'reschedule' && !dates[req.id]) {
      setError('Set the agreed date before approving.');
      return;
    }
    const confirmText =
      outcome === 'declined'
        ? `Decline this request from ${req.customerName || 'the customer'}?`
        : req.kind === 'cancel'
          ? `Cancel "${humanize(req.parentLabel)}"? This marks the booking cancelled.`
          : `Move "${humanize(req.parentLabel)}" to ${dates[req.id]}?`;
    if (!window.confirm(confirmText)) return;

    setBusyId(req.id);
    setError(null);
    try {
      await callFn('resolveChangeRequest', {
        requestId: req.id,
        outcome,
        newDate:
          req.kind === 'reschedule' && outcome === 'approved'
            ? new Date(`${dates[req.id]}T09:00:00`).toISOString()
            : undefined,
        message:
          outcome === 'declined'
            ? 'We could not make this change. We will call you to discuss.'
            : '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Panel>
      <PanelHeader
        title={`${requests.length} customer request${requests.length === 1 ? '' : 's'} waiting`}
        sub="Date changes and cancellations asked for in the app"
      />
      <div className="p-4 space-y-3">
        {error && <p className="text-sm text-red-400">{error}</p>}
        {requests.map((req) => (
          <div
            key={req.id}
            className="rounded-lg p-4"
            style={{
              background:
                req.kind === 'cancel'
                  ? 'rgba(220,80,80,0.06)'
                  : 'rgba(201,168,76,0.06)',
              border:
                req.kind === 'cancel'
                  ? '1px solid rgba(220,80,80,0.20)'
                  : '1px solid rgba(201,168,76,0.20)',
            }}
          >
            <div className="flex items-start gap-3">
              {req.kind === 'cancel' ? (
                <XCircle className="w-4 h-4 mt-0.5 text-red-400 shrink-0" />
              ) : (
                <CalendarClock className="w-4 h-4 mt-0.5 text-[#C9A84C] shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] text-gray-100">
                  {req.kind === 'cancel'
                    ? 'Wants to cancel'
                    : 'Wants a different date'}
                  {' — '}
                  <Link
                    href={
                      req.parentType === 'booking'
                        ? `/bookings?open=${req.parentId}`
                        : `/weddings?open=${req.parentId}`
                    }
                    className="underline decoration-dotted"
                  >
                    {humanize(req.parentLabel)}
                  </Link>
                </p>
                <p className="text-[11.5px] text-gray-400 mt-1">
                  {req.customerName || 'Customer'}
                  {req.customerPhone && (
                    <>
                      {' · '}
                      <a
                        href={`tel:${req.customerPhone}`}
                        className="inline-flex items-center gap-1 underline"
                      >
                        <Phone className="w-3 h-3" />
                        {req.customerPhone}
                      </a>
                    </>
                  )}
                </p>
                {req.reason && (
                  <p className="text-[12px] text-gray-300 mt-2 italic">
                    “{req.reason}”
                  </p>
                )}
                {req.kind === 'reschedule' && (
                  <>
                    <div className="flex items-center gap-3 mt-3">
                      <span className="text-[11px] text-gray-500">
                        Asked for {fmt(req.preferredDate)} · agree on
                      </span>
                      <input
                        type="date"
                        value={dates[req.id] ?? ''}
                        onChange={(e) =>
                          setDates((d) => ({ ...d, [req.id]: e.target.value }))
                        }
                        className="input-field py-1 px-2 text-[12px] w-auto"
                      />
                    </div>
                    {req.parentType === 'wedding' && (
                      <p className="text-[10.5px] text-gray-500 mt-2">
                        Each function keeps its own date — open the wedding&apos;s
                        Events tab to move them, then re-check the Schedule for
                        crew clashes.
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 mt-3 pl-7">
              <button
                onClick={() => void resolve(req, 'approved')}
                disabled={busyId === req.id}
                className="btn-primary py-1.5 px-3 text-[11.5px] flex items-center gap-1.5 disabled:opacity-40"
              >
                {busyId === req.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                {req.kind === 'cancel' ? 'Cancel the booking' : 'Confirm new date'}
              </button>
              <button
                onClick={() => void resolve(req, 'declined')}
                disabled={busyId === req.id}
                className="btn-subtle py-1.5 px-3 text-[11.5px] flex items-center gap-1.5 disabled:opacity-40"
              >
                <X className="w-3.5 h-3.5" />
                Not possible
              </button>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
