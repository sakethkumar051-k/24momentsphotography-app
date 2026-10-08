'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  doc,
  updateDoc,
  getDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';
import { formatDateTime, cn } from '@/lib/utils';
import type {
  GearAssetDocument,
  GearCheckoutDocument,
  GearCheckoutStatus,
  GearAssetStatus,
} from '@/types';
import { Camera, LogIn, LogOut, Loader2, X } from 'lucide-react';

interface Props {
  weddingId: string;
  eventId?: string;
  eventLabel?: string;
  onToast: (msg: string, type: 'success' | 'error') => void;
}

export function WeddingGearPanel({
  weddingId,
  eventId,
  eventLabel,
  onToast,
}: Props) {
  const adminUid = useAdminAuthUid();
  const [adminName, setAdminName] = useState('Admin');
  const [checkouts, setCheckouts] = useState<GearCheckoutDocument[]>([]);
  const [assets, setAssets] = useState<GearAssetDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [returning, setReturning] = useState<GearCheckoutDocument | null>(
    null,
  );

  useEffect(() => {
    if (!adminUid) return;
    getDoc(doc(clientDb, 'users', adminUid))
      .then((snap) => {
        if (snap.exists()) {
          const name = (snap.data() as { name?: string }).name;
          if (name) setAdminName(name);
        }
      })
      .catch(() => {});
  }, [adminUid]);

  useEffect(() => {
    const q = query(
      collection(clientDb, 'gearCheckouts'),
      where('weddingId', '==', weddingId),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as GearCheckoutDocument),
        );
        rows.sort((a, b) => {
          const aT = a.checkedOutAt?.toMillis?.() ?? 0;
          const bT = b.checkedOutAt?.toMillis?.() ?? 0;
          return bT - aT;
        });
        setCheckouts(rows);
        setLoading(false);
      },
      (err) => {
        console.warn('wedding gear checkouts', err);
        setLoading(false);
      },
    );
    return () => unsub();
  }, [weddingId]);

  useEffect(() => {
    const q = query(
      collection(clientDb, 'gearAssets'),
      where('status', '==', 'in_studio'),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAssets(
          snap.docs.map(
            (d) => ({ id: d.id, ...d.data() } as GearAssetDocument),
          ),
        );
      },
      (err) => console.warn('in_studio assets', err),
    );
    return () => unsub();
  }, []);

  const scoped = useMemo(() => {
    if (!eventId) return checkouts;
    return checkouts.filter((c) => c.weddingEventId === eventId);
  }, [checkouts, eventId]);

  const open = scoped.filter((c) => c.status === 'out');
  const closed = scoped.filter((c) => c.status !== 'out');

  if (!eventId) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5" />
          Gear & kits
        </p>
        <p className="text-sm text-gray-500 italic">
          Select an event to check gear in and out for this wedding.
        </p>
        {checkouts.length > 0 && (
          <CheckoutList rows={checkouts.slice(0, 10)} />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5" />
          Gear & kits
          {eventLabel ? (
            <span className="normal-case tracking-normal text-gray-600">
              · {eventLabel}
            </span>
          ) : null}
        </p>
        <button
          type="button"
          onClick={() => setCheckoutOpen(true)}
          disabled={assets.length === 0}
          className="text-xs text-gold hover:text-gold-light flex items-center gap-1 disabled:opacity-40"
        >
          <LogOut className="w-3.5 h-3.5" />
          Check out
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : scoped.length === 0 ? (
        <p className="text-sm text-gray-500 italic">
          No gear checked out for this event yet.
        </p>
      ) : (
        <div className="space-y-3">
          {open.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] uppercase tracking-wider text-amber-400/80">
                Out now
              </p>
              {open.map((c) => (
                <div
                  key={c.id}
                  className="bg-[#0F0F17] rounded-lg border border-[#2A2A3A]/60 p-3 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-[#F5F2EA]">{c.assetName}</p>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      {c.assetKind} · by {c.checkedOutByName}
                      {c.checkedOutAt
                        ? ` · ${formatDateTime(c.checkedOutAt)}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReturning(c)}
                    className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Return
                  </button>
                </div>
              ))}
            </div>
          )}
          {closed.length > 0 && (
            <div className="space-y-2">
              <p className="text-[10px] uppercase tracking-wider text-gray-500">
                Returned
              </p>
              <CheckoutList rows={closed.slice(0, 8)} />
            </div>
          )}
        </div>
      )}

      {checkoutOpen && (
        <QuickCheckoutModal
          weddingId={weddingId}
          eventId={eventId}
          assets={assets}
          adminUid={adminUid}
          adminName={adminName}
          onClose={() => setCheckoutOpen(false)}
          onToast={onToast}
        />
      )}

      {returning && (
        <QuickReturnModal
          checkout={returning}
          adminUid={adminUid}
          onClose={() => setReturning(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
}

function CheckoutList({ rows }: { rows: GearCheckoutDocument[] }) {
  return (
    <div className="space-y-1.5">
      {rows.map((c) => (
        <div
          key={c.id}
          className="bg-[#0F0F17] rounded-lg border border-[#2A2A3A]/40 px-3 py-2 flex justify-between gap-2"
        >
          <div className="min-w-0">
            <p className="text-sm text-gray-200">{c.assetName}</p>
            <p className="text-[10px] text-gray-500">
              {c.weddingEventId ? `Event ${c.weddingEventId.slice(0, 8)}` : ''}{' '}
              · {c.checkedOutByName}
            </p>
          </div>
          <span
            className={cn(
              'badge text-[10px] shrink-0 h-fit',
              c.status === 'out' && 'bg-amber-500/15 text-amber-400',
              c.status === 'returned' && 'bg-emerald-500/15 text-emerald-400',
              c.status === 'damaged' && 'bg-orange-500/15 text-orange-400',
              c.status === 'missing' && 'bg-red-500/15 text-red-400',
            )}
          >
            {c.status}
          </span>
        </div>
      ))}
    </div>
  );
}

function QuickCheckoutModal({
  weddingId,
  eventId,
  assets,
  adminUid,
  adminName,
  onClose,
  onToast,
}: {
  weddingId: string;
  eventId: string;
  assets: GearAssetDocument[];
  adminUid: string | null | undefined;
  adminName: string;
  onClose: () => void;
  onToast: (msg: string, type: 'success' | 'error') => void;
}) {
  const [assetId, setAssetId] = useState(assets[0]?.id ?? '');
  const [conditionOut, setConditionOut] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!adminUid) {
      onToast('Not signed in', 'error');
      return;
    }
    const asset = assets.find((a) => a.id === assetId);
    if (!asset) {
      onToast('Select an asset', 'error');
      return;
    }
    setSaving(true);
    try {
      const parentId = `${weddingId}__${eventId}`;
      await addDoc(collection(clientDb, 'gearCheckouts'), {
        assetId: asset.id,
        assetName: asset.name,
        assetKind: asset.kind,
        parentType: 'weddingEvent',
        parentId,
        weddingId,
        weddingEventId: eventId,
        bookingId: null,
        checkedOutByUid: adminUid,
        checkedOutByName: adminName,
        checkedOutAt: serverTimestamp(),
        returnedAt: null,
        returnedByUid: null,
        conditionOut: conditionOut.trim() || null,
        conditionIn: null,
        notes: null,
        status: 'out' as GearCheckoutStatus,
      });
      await updateDoc(doc(clientDb, 'gearAssets', asset.id), {
        status: 'checked_out',
        updatedAt: serverTimestamp(),
      });
      onToast(`${asset.name} checked out`, 'success');
      onClose();
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Checkout failed',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-40"
        onClick={onClose}
      />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="bg-[#121214] border border-[#2A2A3A] rounded-2xl w-full max-w-md shadow-2xl">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#2A2A3A]">
            <h3 className="text-sm font-semibold text-[#F5F2EA]">
              Check out gear
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded hover:bg-white/10 text-gray-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="p-5 space-y-3">
            <div>
              <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1.5 block">
                Asset
              </label>
              <select
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2.5 text-sm text-[#F5F2EA] outline-none focus:border-gold/50"
              >
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.kind})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1.5 block">
                Condition out
              </label>
              <textarea
                value={conditionOut}
                onChange={(e) => setConditionOut(e.target.value)}
                rows={2}
                placeholder="Optional…"
                className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2.5 text-sm text-[#F5F2EA] outline-none focus:border-gold/50 resize-none"
              />
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2 rounded-lg text-sm text-gray-400 hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !assetId}
                className="btn-gold flex-1 flex items-center justify-center gap-2 text-sm disabled:opacity-40"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Check out
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}

function QuickReturnModal({
  checkout,
  adminUid,
  onClose,
  onToast,
}: {
  checkout: GearCheckoutDocument;
  adminUid: string | null | undefined;
  onClose: () => void;
  onToast: (msg: string, type: 'success' | 'error') => void;
}) {
  const [conditionIn, setConditionIn] = useState('');
  const [status, setStatus] =
    useState<Exclude<GearCheckoutStatus, 'out'>>('returned');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!adminUid) {
      onToast('Not signed in', 'error');
      return;
    }
    setSaving(true);
    try {
      const assetStatus: GearAssetStatus =
        status === 'damaged' ? 'maintenance' : 'in_studio';
      await updateDoc(doc(clientDb, 'gearCheckouts', checkout.id), {
        returnedAt: serverTimestamp(),
        returnedByUid: adminUid,
        conditionIn: conditionIn.trim() || null,
        status,
      });
      await updateDoc(doc(clientDb, 'gearAssets', checkout.assetId), {
        status: assetStatus,
        updatedAt: serverTimestamp(),
      });
      onToast(`${checkout.assetName} returned`, 'success');
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Return failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-40"
        onClick={onClose}
      />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="bg-[#121214] border border-[#2A2A3A] rounded-2xl w-full max-w-md shadow-2xl">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#2A2A3A]">
            <h3 className="text-sm font-semibold text-[#F5F2EA]">
              Return · {checkout.assetName}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded hover:bg-white/10 text-gray-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="p-5 space-y-3">
            <div className="flex gap-2">
              {(
                [
                  ['returned', 'OK'],
                  ['damaged', 'Damaged'],
                  ['missing', 'Missing'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setStatus(v)}
                  className={cn(
                    'flex-1 py-2 rounded-lg text-xs border',
                    status === v
                      ? 'border-gold/50 bg-gold/10 text-gold'
                      : 'border-[#2A2A3A] text-gray-400',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <textarea
              value={conditionIn}
              onChange={(e) => setConditionIn(e.target.value)}
              rows={2}
              placeholder="Condition in…"
              className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2.5 text-sm text-[#F5F2EA] outline-none focus:border-gold/50 resize-none"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2 rounded-lg text-sm text-gray-400 hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-gold flex-1 flex items-center justify-center gap-2 text-sm disabled:opacity-40"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Return
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
