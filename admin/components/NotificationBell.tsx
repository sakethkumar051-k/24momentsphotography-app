'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  Timestamp,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';
import { useDialog } from '@/hooks/useDialog';
import { Bell, CheckCheck, X } from 'lucide-react';

interface Notification {
  id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: Timestamp | null;
  data?: Record<string, string>;
}

function ago(ts: Timestamp | null): string {
  if (!ts?.toDate) return '';
  const mins = Math.round((Date.now() - ts.toDate().getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/** Where a notification should take the admin, based on its payload. */
function hrefFor(data?: Record<string, string>): string | null {
  if (!data) return null;
  if (data.parentType === 'wedding' && data.parentId) {
    return `/weddings?open=${data.parentId}`;
  }
  if (data.parentType === 'booking' && data.parentId) {
    return `/bookings?open=${data.parentId}`;
  }
  if (data.weddingId) return `/weddings?open=${data.weddingId}`;
  if (data.bookingId) return `/bookings?open=${data.bookingId}`;
  return null;
}

/**
 * The topbar bell. Reads the same `notifications` documents the mobile app
 * shows, so anything the system told an admin about is reachable from every
 * page instead of only from whichever screen happened to be open.
 */
export default function NotificationBell() {
  const uid = useAdminAuthUid();
  const router = useRouter();
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [actionError, setActionError] = useState('');
  const [marking, setMarking] = useState(false);
  const dialog = useDialog(() => setOpen(false), open);

  useEffect(() => {
    if (!uid) return;
    setItems([]); setLoadError(false);
    const unsub = onSnapshot(
      query(
        collection(clientDb, 'notifications'),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(25),
      ),
      (snap) => {
        setItems(
          snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Notification),
        );
      },
      () => setLoadError(true),
    );
    return () => unsub();
  }, [uid, attempt]);

  const unread = useMemo(() => items.filter((i) => !i.read).length, [items]);

  async function markRead(id: string) {
    try { await updateDoc(doc(clientDb, 'notifications', id), { read: true }); }
    catch { setActionError('Could not mark this alert read. Please try again.'); }
  }

  async function markAllRead() {
    setMarking(true); setActionError('');
    try { await Promise.all(items.filter((i) => !i.read).map((i) => markRead(i.id))); }
    finally { setMarking(false); }
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative w-[32px] h-[32px] rounded-[8px] bg-white/[0.03] border border-white/[0.06] flex items-center justify-center hover:border-gold/30 transition-colors"
        aria-label={
          unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'
        }
      >
        <Bell className="w-[14px] h-[14px] text-[#A1A1AC]" />
        {unread > 0 && (
          <span className="absolute top-[7px] right-[7px] w-[6px] h-[6px] rounded-full bg-gold" />
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
            aria-hidden
          />
          <div
            ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Notifications"
            data-notification-panel
            className="fixed left-3 right-3 top-28 sm:absolute sm:left-auto sm:right-0 sm:top-[46px] sm:w-[340px] z-50 rounded-[10px] overflow-hidden max-h-[calc(100dvh-128px)] overflow-y-auto"
            style={{
              background: '#17171B',
              border: '1px solid rgba(255,255,255,0.08)',
              boxShadow: '0 14px 40px rgba(0,0,0,0.55)',
            }}
          >
            <div
              className="flex items-center justify-between px-4 py-3"
              style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}
            >
              <span className="text-[12.5px] text-[#F5F2EA]">
                Notifications
              </span>
              {unread > 0 && (
                <button
                  disabled={marking}
                  onClick={() => void markAllRead()}
                  className="flex items-center gap-1 text-[11px] text-[#A1A1AC] hover:text-[#F5F2EA]"
                >
                  <CheckCheck className="w-3 h-3" />
                  Mark all read
                </button>
              )}
              <button type="button" aria-label="Close notifications" onClick={() => setOpen(false)} className="p-2 text-gray-400"><X size={18} /></button>
            </div>

            <div style={{ maxHeight: 380, overflowY: 'auto' }}>
              {actionError && <p role="alert" className="p-3 text-sm text-red-300">{actionError}</p>}
              {loadError ? <div role="alert" className="p-4 text-sm text-red-300">Could not load notifications. <button type="button" className="underline" onClick={() => setAttempt(value => value + 1)}>Try again</button></div> : items.length === 0 ? (
                <p className="px-4 py-6 text-[12px] text-[#A1A1AC] text-center">
                  Nothing yet.
                </p>
              ) : (
                items.map((n) => {
                  const href = hrefFor(n.data);
                  return (
                    <button
                      key={n.id}
                      onClick={() => {
                        void markRead(n.id);
                        if (href) {
                          setOpen(false);
                          router.push(href);
                        }
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-white/[0.04] block"
                      style={{
                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                        background: n.read
                          ? undefined
                          : 'rgba(201,168,76,0.05)',
                      }}
                    >
                      <div className="flex items-start gap-2">
                        {!n.read && (
                          <span
                            className="mt-[6px] w-[5px] h-[5px] rounded-full shrink-0"
                            style={{ background: '#C9A84C' }}
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-[12.5px] text-[#F5F2EA]">
                            {n.title}
                          </p>
                          <p className="text-[11.5px] text-[#A1A1AC] mt-0.5">
                            {n.body}
                          </p>
                          <p className="text-[10.5px] text-[#8A8A95] mt-1">
                            {ago(n.createdAt)}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
