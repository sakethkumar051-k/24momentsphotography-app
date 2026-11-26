'use client';

import { useDialog } from '@/hooks/useDialog';
import { mutateGear } from '@/lib/gear-actions';
import LoadError from '@/components/studio/LoadError';

import { cloneElement, isValidElement, useEffect, useId, useMemo, useState, type ReactElement } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  collection,
  query,
  orderBy,
  limit,
  addDoc,
  doc,
  updateDoc,
  getDocs,
  getDoc,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';
import { adminGet } from '@/lib/admin-fetch';
import { formatDateTime, shortId, cn } from '@/lib/utils';
import type {
  GearAssetDocument,
  GearAssetKind,
  GearAssetStatus,
  GearCheckoutDocument,
  GearCheckoutStatus,
} from '@/types';
import {
  Camera,
  Plus,
  X,
  Loader2,
  LogOut,
  LogIn,
  Search,
} from 'lucide-react';

interface Props {
  onToast: (msg: string, type: 'success' | 'error') => void;
}

const KIND_OPTIONS: { value: GearAssetKind; label: string }[] = [
  { value: 'camera', label: 'Camera' },
  { value: 'lens', label: 'Lens' },
  { value: 'drone', label: 'Drone' },
  { value: 'light', label: 'Light' },
  { value: 'audio', label: 'Audio' },
  { value: 'tripod', label: 'Tripod' },
  { value: 'disk', label: 'Disk' },
  { value: 'other', label: 'Other' },
];

const STATUS_STYLE: Record<
  GearAssetStatus,
  { label: string; className: string }
> = {
  in_studio: {
    label: 'In studio',
    className: 'bg-emerald-500/15 text-emerald-400',
  },
  checked_out: {
    label: 'Checked out',
    className: 'bg-amber-500/15 text-amber-400',
  },
  maintenance: {
    label: 'Maintenance',
    className: 'bg-orange-500/15 text-orange-400',
  },
  retired: {
    label: 'Retired',
    className: 'bg-gray-500/20 text-gray-400',
  },
};

const RETURN_STATUSES: {
  value: Exclude<GearCheckoutStatus, 'out'>;
  label: string;
}[] = [
  { value: 'returned', label: 'Returned OK' },
  { value: 'damaged', label: 'Damaged' },
  { value: 'missing', label: 'Missing' },
];

function parentLabel(c: GearCheckoutDocument & { parentName?: string }): string {
  if (c.parentName) return c.parentName;
  if (c.parentType === 'booking') {
    return `Booking ${shortId(c.bookingId || c.parentId)}`;
  }
  const w = c.weddingId ? shortId(c.weddingId) : '—';
  const e = c.weddingEventId ? shortId(c.weddingEventId) : '—';
  return `Wedding ${w} · Event ${e}`;
}

export function GearAssetsPanel({ onToast }: Props) {
  const adminUid = useAdminAuthUid();
  const [adminName, setAdminName] = useState('Admin');
  const [showAdd, setShowAdd] = useState(false);
  const [checkoutAsset, setCheckoutAsset] =
    useState<GearAssetDocument | null>(null);
  const [returnAsset, setReturnAsset] = useState<GearAssetDocument | null>(
    null,
  );

  const { data, isLoading: loading, isError, refetch } = useQuery({
    queryKey: ['admin-gear'],
    queryFn: async () => {
      const res = await adminGet('/api/admin/gear');
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ||
            `Failed to load gear (${res.status})`,
        );
      }
      return (await res.json()) as {
        assets: GearAssetDocument[];
        checkouts: GearCheckoutDocument[];
      };
    },
    refetchInterval: 20_000,
  });
  const assets = data?.assets ?? [];
  const checkouts = data?.checkouts ?? [];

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

  const openCheckoutByAsset = useMemo(() => {
    const map = new Map<string, GearCheckoutDocument>();
    for (const c of checkouts) {
      if ((c.status === 'out' || c.status === 'missing') && !map.has(c.assetId)) {
        map.set(c.assetId, c);
      }
    }
    return map;
  }, [checkouts]);

  return (
    <div className="space-y-6">
      {isError && <LoadError subject="equipment and checkouts" retry={() => { void refetch(); }} />}
      {/* Assets header */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5" />
          Gear assets
        </p>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="text-xs text-gold hover:text-gold-light flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          Add asset
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : assets.length === 0 ? (
        <p className="text-sm text-gray-500 italic">
          No gear assets yet — add cameras, lenses, and kits to track chain of
          custody.
        </p>
      ) : (
        <div className="space-y-2">
          {assets.map((a) => {
            const style = STATUS_STYLE[a.status] ?? STATUS_STYLE.retired;
            return (
              <div
                key={a.id}
                className="bg-[#0F0F17] rounded-lg border border-[#2A2A3A]/60 p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm text-[#F5F2EA] font-medium">{a.name}</p>
                      <span
                        className={cn(
                          'badge text-[10px] px-1.5 py-0.5 rounded',
                          style.className,
                        )}
                      >
                        {style.label}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-gray-500">
                        {a.kind}
                      </span>
                    </div>
                    {a.serialNumber && (
                      <p className="text-[11px] font-mono text-gray-500 mt-0.5">
                        S/N {a.serialNumber}
                      </p>
                    )}
                    {a.notes && (
                      <p className="text-xs text-gray-400 mt-1 whitespace-pre-wrap">
                        {a.notes}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0">
                    {a.status === 'in_studio' && (
                      <button
                        type="button"
                        onClick={() => setCheckoutAsset(a)}
                        className="text-xs text-gold hover:text-gold-light flex items-center gap-1 px-2 py-1.5 rounded-md hover:bg-white/5"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Check out
                      </button>
                    )}
                    {a.status === 'checked_out' && (
                      <button
                        type="button"
                        onClick={() => setReturnAsset(a)}
                        className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 px-2 py-1.5 rounded-md hover:bg-white/5"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        Return
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent checkouts */}
      <div>
        <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">
          Recent checkouts
        </p>
        {checkouts.length === 0 ? (
          <p className="text-sm text-gray-500 italic">No checkouts yet.</p>
        ) : (
          <div className="bg-[#121214] border border-[#2A2A3A] rounded-xl overflow-hidden">
            <div className="divide-y divide-[#2A2A3A]/60">
              {checkouts.map((c) => (
                <div
                  key={c.id}
                  className="px-4 py-3 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-[#F5F2EA]">
                      {c.assetName}{' '}
                      <span className="text-[10px] uppercase text-gray-500">
                        {c.assetKind}
                      </span>
                    </p>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      {parentLabel(c)} · by {c.checkedOutByName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={cn(
                        'badge text-[10px]',
                        c.status === 'out' && 'bg-amber-500/15 text-amber-400',
                        c.status === 'returned' &&
                          'bg-emerald-500/15 text-emerald-400',
                        c.status === 'damaged' &&
                          'bg-orange-500/15 text-orange-400',
                        c.status === 'missing' && 'bg-red-500/15 text-red-400',
                      )}
                    >
                      {c.status === 'out' ? 'Out' : RETURN_STATUSES.find(r => r.value === c.status)?.label ?? c.status}
                    </span>
                    <p className="text-[10px] text-gray-500 mt-1">
                      Out{' '}
                      {c.checkedOutAt
                        ? formatDateTime(c.checkedOutAt)
                        : '—'}
                    </p>
                    {c.returnedAt && (
                      <p className="text-[10px] text-gray-500">
                        In {formatDateTime(c.returnedAt)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {showAdd && (
        <AddAssetModal
          adminUid={adminUid}
          onClose={() => setShowAdd(false)}
          onToast={onToast}
        />
      )}

      {checkoutAsset && (
        <CheckoutModal
          asset={checkoutAsset}
          adminUid={adminUid}
          adminName={adminName}
          onClose={() => setCheckoutAsset(null)}
          onToast={onToast}
        />
      )}

      {returnAsset && (
        <ReturnModal
          asset={returnAsset}
          openCheckout={openCheckoutByAsset.get(returnAsset.id) ?? null}
          adminUid={adminUid}
          onClose={() => setReturnAsset(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
}

function AddAssetModal({
  adminUid,
  onClose,
  onToast,
}: {
  adminUid: string | null | undefined;
  onClose: () => void;
  onToast: (msg: string, type: 'success' | 'error') => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GearAssetKind>('camera');
  const [serialNumber, setSerialNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Name is required');
      return;
    }
    setSaving(true);
    try {
      await mutateGear({ action: 'createAsset', requestId, name: name.trim(), kind, serialNumber: serialNumber.trim(), notes: notes.trim() });
      await queryClient.invalidateQueries({ queryKey: ['admin-gear'] });
      onToast('Asset added', 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add asset');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title="Add gear asset" onClose={() => { if (!saving) onClose(); }}>
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <Field label="Name" required>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Sony A7 IV"
            className={inputClass}
            required
          />
        </Field>
        <Field label="Kind" required>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as GearAssetKind)}
            className={inputClass}
          >
            {KIND_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Serial number">
          <input
            value={serialNumber}
            onChange={(e) => setSerialNumber(e.target.value)}
            placeholder="Optional"
            className={inputClass}
          />
        </Field>
        <Field label="Notes">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes…"
            rows={2}
            className={cn(inputClass, 'resize-none')}
          />
        </Field>
        <ModalActions error={error} saving={saving} onClose={onClose} submitLabel="Add" />
      </form>
    </ModalShell>
  );
}

function CheckoutModal({
  asset,
  adminUid,
  adminName,
  onClose,
  onToast,
}: {
  asset: GearAssetDocument;
  adminUid: string | null | undefined;
  adminName: string;
  onClose: () => void;
  onToast: (msg: string, type: 'success' | 'error') => void;
}) {
  const queryClient = useQueryClient();
  const [parentType, setParentType] = useState<'booking' | 'weddingEvent'>(
    'booking',
  );
  const [bookingId, setBookingId] = useState('');
  const [bookingLabel, setBookingLabel] = useState('');
  const [bookingQuery, setBookingQuery] = useState('');
  const [bookingHits, setBookingHits] = useState<
    { id: string; customerName: string; serviceType: string }[]
  >([]);
  const [showHits, setShowHits] = useState(false);
  const [weddingId, setWeddingId] = useState('');
  const [eventId, setEventId] = useState('');
  const [conditionOut, setConditionOut] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());

  const projects = useQuery({
    queryKey: ['gear-checkout-projects'],
    queryFn: async () => {
      const [bookings, weddings] = await Promise.all([adminGet('/api/admin/bookings'), adminGet('/api/admin/weddings')]);
      if (!bookings.ok || !weddings.ok) throw new Error('Could not load jobs');
      const [b, w] = await Promise.all([bookings.json(), weddings.json()]);
      return { bookings: b.bookings as Array<{ id: string; customerName: string; serviceType: string; status: string }>, weddings: w.weddings as Array<{ id: string; brideName: string; groomName: string; status: string }> };
    },
  });
  const functions = useQuery({
    queryKey: ['gear-checkout-functions', weddingId], enabled: parentType === 'weddingEvent' && !!weddingId,
    queryFn: async () => {
      const response = await adminGet(`/api/admin/wedding-events?weddingId=${encodeURIComponent(weddingId)}`);
      if (!response.ok) throw new Error('Could not load functions');
      const body = await response.json();
      return body.events as Array<{ id: string; eventType: string; customLabel?: string; location?: string }>;
    },
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    let parentId = '';
    let bookingIdVal: string | null = null;
    let weddingIdVal: string | null = null;
    let weddingEventIdVal: string | null = null;

    if (parentType === 'booking') {
      if (!bookingId.trim()) {
        setError('Select a booking');
        return;
      }
      parentId = bookingId.trim();
      bookingIdVal = bookingId.trim();
    } else {
      if (!weddingId.trim() || !eventId.trim()) {
        setError('Choose a wedding and function');
        return;
      }
      weddingIdVal = weddingId.trim();
      weddingEventIdVal = eventId.trim();
      parentId = `${weddingIdVal}__${weddingEventIdVal}`;
    }

    setSaving(true);
    try {
      await mutateGear({ action: 'checkout', requestId, assetId: asset.id, parentType, ...(bookingIdVal ? { bookingId: bookingIdVal } : { weddingId: weddingIdVal, eventId: weddingEventIdVal }), conditionOut: conditionOut.trim() });
      await queryClient.invalidateQueries({ queryKey: ['admin-gear'] });
      onToast(`${asset.name} checked out`, 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title={`Check out · ${asset.name}`} onClose={() => { if (!saving) onClose(); }}>
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <Field label="Assign to">
          <div className="flex gap-2">
            {(['booking', 'weddingEvent'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setParentType(t)}
                className={cn(
                  'flex-1 py-2 rounded-lg text-xs font-medium border transition-colors',
                  parentType === t
                    ? 'border-gold/50 bg-gold/10 text-gold'
                    : 'border-[#2A2A3A] text-gray-400 hover:text-[#F5F2EA]',
                )}
              >
                {t === 'booking' ? 'Booking' : 'Wedding event'}
              </button>
            ))}
          </div>
        </Field>

        {projects.isPending ? <p role="status">Loading jobs…</p> : projects.isError ? <LoadError subject="jobs" retry={() => { void projects.refetch(); }} /> : <>
          {parentType === 'booking' ? <Field label="Booking" required><select required aria-label="Booking" className={inputClass} value={bookingId} onChange={e => setBookingId(e.target.value)}><option value="">Choose a booking</option>{projects.data.bookings.filter(b => !['cancelled', 'declined'].includes(b.status)).map(b => <option key={b.id} value={b.id}>{b.customerName || 'Customer'} · {b.serviceType ? (b.serviceType.charAt(0).toUpperCase() + b.serviceType.slice(1)).replace(/_/g, ' ') : 'Booking'}</option>)}</select></Field> : <>
            <Field label="Wedding" required><select required aria-label="Wedding" className={inputClass} value={weddingId} onChange={e => { setWeddingId(e.target.value); setEventId(''); }}><option value="">Choose a wedding</option>{projects.data.weddings.filter(w => w.status !== 'cancelled').map(w => <option key={w.id} value={w.id}>{w.brideName} & {w.groomName}</option>)}</select></Field>
            {weddingId && (functions.isPending ? <p role="status">Loading functions…</p> : functions.isError ? <LoadError subject="wedding functions" retry={() => { void functions.refetch(); }} /> : <Field label="Function" required><select required aria-label="Function" className={inputClass} value={eventId} onChange={e => setEventId(e.target.value)}><option value="">Choose a function</option>{functions.data.map(f => <option key={f.id} value={f.id}>{f.customLabel || (f.eventType ? (f.eventType.charAt(0).toUpperCase() + f.eventType.slice(1)).replace(/_/g, ' ') : 'Function')}{f.location ? ` · ${f.location}` : ''}</option>)}</select></Field>)}
          </>}
        </>}

        <Field label="Condition out">
          <textarea
            value={conditionOut}
            onChange={(e) => setConditionOut(e.target.value)}
            placeholder="Notes on condition leaving studio…"
            rows={2}
            className={cn(inputClass, 'resize-none')}
          />
        </Field>

        <p className="text-[11px] text-gray-500">
          Checking out as <span className="text-gray-300">{adminName}</span>
        </p>

        <ModalActions
          error={error}
          saving={saving}
          onClose={onClose}
          submitLabel="Check out"
        />
      </form>
    </ModalShell>
  );
}

function ReturnModal({
  asset,
  openCheckout,
  adminUid,
  onClose,
  onToast,
}: {
  asset: GearAssetDocument;
  openCheckout: GearCheckoutDocument | null;
  adminUid: string | null | undefined;
  onClose: () => void;
  onToast: (msg: string, type: 'success' | 'error') => void;
}) {
  const queryClient = useQueryClient();
  const [conditionIn, setConditionIn] = useState('');
  const [status, setStatus] =
    useState<Exclude<GearCheckoutStatus, 'out'>>('returned');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());

  async function resolveOpenCheckout(): Promise<GearCheckoutDocument | null> {
    if (openCheckout) return openCheckout;
    try {
      const snap = await getDocs(
        query(
          collection(clientDb, 'gearCheckouts'),
          where('assetId', '==', asset.id),
          where('status', 'in', ['out', 'missing']),
          limit(1),
        ),
      );
      if (snap.empty) return null;
      const d = snap.docs[0];
      return { id: d.id, ...d.data() } as GearCheckoutDocument;
    } catch {
      return null;
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const checkout = await resolveOpenCheckout();
      if (!checkout) {
        setError('No open checkout found for this asset');
        setSaving(false);
        return;
      }

      await mutateGear({ action: 'return', requestId, checkoutId: checkout.id, status, conditionIn: conditionIn.trim() });
      await queryClient.invalidateQueries({ queryKey: ['admin-gear'] });
      onToast(status === 'damaged'
          ? `${asset.name} returned — marked for maintenance`
          : status === 'missing' ? `${asset.name} marked missing; it remains unavailable` : `${asset.name} returned to studio`,
        'success',
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Return failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title={`Return · ${asset.name}`} onClose={() => { if (!saving) onClose(); }}>
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        {openCheckout && (
          <p className="text-[11px] text-gray-500">
            From {parentLabel(openCheckout)} · out{' '}
            {openCheckout.checkedOutAt
              ? formatDateTime(openCheckout.checkedOutAt)
              : '—'}
          </p>
        )}
        <Field label="Return status" required>
          <div className="flex gap-2">
            {RETURN_STATUSES.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => setStatus(s.value)}
                className={cn(
                  'flex-1 py-2 rounded-lg text-xs font-medium border transition-colors',
                  status === s.value
                    ? 'border-gold/50 bg-gold/10 text-gold'
                    : 'border-[#2A2A3A] text-gray-400 hover:text-[#F5F2EA]',
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Condition in">
          <textarea
            value={conditionIn}
            onChange={(e) => setConditionIn(e.target.value)}
            placeholder="Notes on condition returning…"
            rows={2}
            className={cn(inputClass, 'resize-none')}
          />
        </Field>
        <ModalActions error={error} saving={saving} onClose={onClose} submitLabel="Return" />
      </form>
    </ModalShell>
  );
}

const inputClass =
  'w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3.5 py-2.5 text-sm text-[#F5F2EA] placeholder:text-gray-600 outline-none transition-all focus:border-gold/50 focus:ring-2 focus:ring-gold/20';

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  const id = useId();
  const control = isValidElement(children) && typeof children.type === 'string' && ['input', 'textarea', 'select'].includes(children.type);
  const content = control ? cloneElement(children as ReactElement<{ id?: string }>, { id }) : children;
  return (
    <div>
      <label htmlFor={control ? id : undefined} className="text-[11px] text-gray-500 uppercase tracking-wider font-medium mb-1.5 block">
        {label}
        {required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {content}
    </div>
  );
}

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const dialog = useDialog(onClose);
  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-40 animate-fade-in"
        onClick={onClose}
      />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="bg-[#121214] border border-[#2A2A3A] rounded-2xl w-full max-w-lg animate-slide-in-up shadow-2xl max-h-[90dvh] overflow-y-auto">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#2A2A3A]">
            <h3
              className="text-lg font-semibold text-[#F5F2EA]"
              style={{ fontFamily: 'Outfit, sans-serif' }}
            >
              {title}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-[#F5F2EA] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          {children}
        </div>
      </div>
    </>
  );
}

function ModalActions({
  error,
  saving,
  onClose,
  submitLabel,
}: {
  error?: string;
  saving: boolean;
  onClose: () => void;
  submitLabel: string;
}) {
  return (
    <>
    {error && <p role="alert" className="rounded-lg border border-red-500/30 px-3 py-2 text-sm text-red-300">{error}</p>}
    <div className="flex gap-3 pt-2">
      <button
        type="button"
        onClick={onClose}
        className="flex-1 py-2.5 rounded-lg text-sm font-medium text-gray-400 hover:text-[#F5F2EA] hover:bg-white/5 transition-all"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={saving}
        className="btn-gold flex-1 flex items-center justify-center gap-2 text-sm disabled:opacity-40"
      >
        {saving && <Loader2 className="w-4 h-4 animate-spin" />}
        {submitLabel}
      </button>
    </div>
    </>
  );
}
