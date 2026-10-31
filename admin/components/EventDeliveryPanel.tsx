'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  query,
  where,
  onSnapshot,
  runTransaction,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import { useDialog } from '@/hooks/useDialog';
import { clientDb } from '@/lib/firebase-client';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';
import MediaUploader from '@/components/MediaUploader';
import { callFn } from '@/lib/call-fn';
import type { DeliveryDocument } from '@/types';
import {
  ImagePlus,
  Loader2,
  Plus,
  Send,
  CheckCircle2,
  X,
} from 'lucide-react';

interface Props {
  weddingId: string;
  eventId: string;
  onToast: (msg: string, type: 'success' | 'error') => void;
}

export function EventDeliveryPanel({ weddingId, eventId, onToast }: Props) {
  const adminUid = useAdminAuthUid();
  const [delivery, setDelivery] = useState<DeliveryDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [showEditor, setShowEditor] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const parentId = `${weddingId}__${eventId}`;

  useEffect(() => {
    setLoading(true); setLoadError(false);
    const q = query(
      collection(clientDb, 'deliveries'),
      where('parentId', '==', parentId),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setDelivery(null);
        } else {
          const d = snap.docs[0];
          setDelivery({ id: d.id, ...d.data() } as DeliveryDocument);
        }
        setLoading(false);
      },
      (err) => {
        console.warn('event delivery listener', err);
        setLoadError(true);
        setLoading(false);
      },
    );
    return () => unsub();
  }, [parentId, attempt]);

  async function release() {
    if (!delivery) return;
    if (
      !window.confirm(
        'Release these photos to the customer?\n\nThey will be visible immediately.',
      )
    )
      return;
    try {
      await callFn('setDeliveryReleased', { deliveryId: delivery.id, released: true });
      onToast('Photos released to customer', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not release';
      onToast(msg, 'error');
    }
  }

  async function unrelease() {
    if (!delivery) return;
    if (
      !window.confirm(
        'Hide these photos from the customer? You can release again later.',
      )
    )
      return;
    try {
      await callFn('setDeliveryReleased', { deliveryId: delivery.id, released: false });
      onToast('Photos unreleased', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not unrelease';
      onToast(msg, 'error');
    }
  }

  if (loadError) return <div role="alert" className="text-sm text-red-300">Could not load deliverables. <button type="button" className="underline" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
          <ImagePlus className="w-3.5 h-3.5" />
          Deliverables
        </p>
        <button
          onClick={() => setShowEditor(true)}
          className="text-xs text-gold hover:text-gold-light flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          {delivery ? 'Edit' : 'Add'}
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : !delivery ? (
        <p className="text-sm text-gray-500 italic">
          No deliverables uploaded yet for this event.
        </p>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-3 text-sm">
            <span className="text-gray-400">
              {delivery.photoCount} photo
              {delivery.photoCount === 1 ? '' : 's'}
            </span>
            {delivery.videoUrls && delivery.videoUrls.length > 0 && (
              <span className="text-gray-400">
                · {delivery.videoUrls.length} video
                {delivery.videoUrls.length === 1 ? '' : 's'}
              </span>
            )}
            <span
              className={
                delivery.released
                  ? 'text-emerald-400 ml-auto'
                  : 'text-amber-400 ml-auto'
              }
            >
              {delivery.released ? '✓ Released' : 'Draft (hidden)'}
            </span>
          </div>
          {delivery.released ? (
            <button
              onClick={unrelease}
              className="btn-outline py-1.5 px-3 text-xs"
            >
              Unrelease
            </button>
          ) : (
            <button
              onClick={release}
              className="btn-gold py-1.5 px-3 text-xs flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              Release to customer
            </button>
          )}

          {delivery.selectedPhotoUrls &&
          delivery.selectedPhotoUrls.length > 0 ? (
            <details className="text-xs text-gray-400 mt-2">
              <summary className="cursor-pointer hover:text-gray-200 text-emerald-400">
                ✓ Customer selected {delivery.selectedPhotoUrls.length} photo
                {delivery.selectedPhotoUrls.length === 1 ? '' : 's'} for the album
              </summary>
              <div className="mt-2 grid grid-cols-4 gap-1">
                {delivery.selectedPhotoUrls.map((url, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={i}
                    src={url}
                    alt={`selected ${i + 1}`}
                    className="w-full aspect-square object-cover rounded border border-emerald-500/40"
                  />
                ))}
              </div>
            </details>
          ) : delivery.released ? (
            <p className="text-[11px] text-gray-500 italic">
              No album selection from customer yet.
            </p>
          ) : null}
        </div>
      )}

      {showEditor && (
        <DeliveryEditor
          weddingId={weddingId}
          eventId={eventId}
          parentId={parentId}
          adminUid={adminUid}
          delivery={delivery}
          onClose={() => setShowEditor(false)}
          onSaved={() => {
            onToast(delivery ? 'Delivery updated' : 'Delivery created', 'success');
            setShowEditor(false);
          }}
          onError={(m) => onToast(m, 'error')}
        />
      )}
    </div>
  );
}

function DeliveryEditor({
  weddingId,
  eventId,
  parentId,
  adminUid,
  delivery,
  onClose,
  onSaved,
  onError,
}: {
  weddingId: string;
  eventId: string;
  parentId: string;
  adminUid: string | null | undefined;
  delivery: DeliveryDocument | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (m: string) => void;
}) {
  const [photoUrlsText, setPhotoUrlsText] = useState(
    delivery?.photoUrls?.join('\n') ?? '',
  );
  const [videoUrlsText, setVideoUrlsText] = useState(
    delivery?.videoUrls?.join('\n') ?? '',
  );
  const [r2Keys, setR2Keys] = useState<string[]>(delivery?.r2Keys ?? []);
  const [uploadedBytes, setUploadedBytes] = useState(
    delivery?.totalSizeBytes ?? 0,
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [deliveryRef] = useState(() => doc(clientDb, 'deliveries', delivery?.id ?? crypto.randomUUID()));
  function close() { if (!saving && !uploading) onClose(); }
  const dialog = useDialog(close);

  function parseUrls(text: string): string[] {
    return text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  }

  async function save() {
    if (!adminUid) {
      onError('Not signed in');
      return;
    }
    if (saving || uploading) return;
    setSaving(true); setSaveError('');
    try {
      const photoUrls = parseUrls(photoUrlsText);
      const videoUrls = parseUrls(videoUrlsText);
      if ([...photoUrls, ...videoUrls].some(url => { try { return new URL(url).protocol !== 'https:'; } catch { return true; } })) throw new Error('Use a complete HTTPS link for each photo or video.');
      await runTransaction(clientDb, async tx => {
        const [current, wedding] = await Promise.all([tx.get(deliveryRef), tx.get(doc(clientDb, 'weddings', weddingId))]);
        if (!wedding.exists() || wedding.data().personalDataDeletedAt || wedding.data().status === 'cancelled') throw new Error('This wedding is no longer available for delivery changes.');
        tx.set(deliveryRef, {
          weddingId, weddingEventId: eventId, parentType: 'weddingEvent', parentId,
          photoUrls, thumbnailUrls: photoUrls, videoUrls, r2Keys, photoCount: photoUrls.length, totalSizeBytes: uploadedBytes,
          ...(current.exists() ? { selectedPhotoUrls: (current.data().selectedPhotoUrls ?? []).filter((url: string) => photoUrls.includes(url)) } : { released: false, uploadedAt: serverTimestamp(), releasedAt: null, uploadedByAdminId: adminUid }),
        }, { merge: true });
      });
      onSaved();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      setSaveError(msg); onError(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-50 animate-fade-in"
        onClick={close}
      />
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={delivery ? "Edit deliverables" : "Add deliverables"} className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[60] w-[calc(100%-24px)] max-h-[90dvh] overflow-y-auto max-w-md bg-[#121214] border border-[#2A2A3A] rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 h-14 border-b border-[#2A2A3A]">
          <h3 className="text-sm font-semibold text-[#F5F2EA]">
            {delivery ? 'Edit deliverables' : 'Add deliverables'}
          </h3>
          <button
            onClick={close}
            aria-label="Close deliverables editor" disabled={saving || uploading}
            className="p-1.5 rounded hover:bg-white/10 text-gray-400 hover:text-[#F5F2EA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {saveError && <p role="alert" className="text-sm text-red-300">{saveError}</p>}
          <MediaUploader
            keyPrefix={`deliveries/${weddingId}/${eventId}`}
            onBusyChange={setUploading}
            onUploaded={({ photoUrls, videoUrls, keys, totalBytes }) => {
              setR2Keys((prev) => [...prev, ...keys]);
              setUploadedBytes((prev) => prev + totalBytes);
              // Append rather than replace: a wedding is usually uploaded in
              // several batches across a few days.
              if (photoUrls.length > 0) {
                setPhotoUrlsText((prev) =>
                  [...parseUrls(prev), ...photoUrls].join('\n'),
                );
              }
              if (videoUrls.length > 0) {
                setVideoUrlsText((prev) =>
                  [...parseUrls(prev), ...videoUrls].join('\n'),
                );
              }
            }}
          />

          <div className="flex items-center justify-between text-[11.5px] px-[10px] py-[8px] rounded-lg bg-white/[0.02] border border-white/[0.06]">
            <span className="text-[#A1A1AC]">Ready to save</span>
            <span className="text-[#F5F2EA] tabular-nums">
              {parseUrls(photoUrlsText).length} photos ·{' '}
              {parseUrls(videoUrlsText).length} videos
            </span>
          </div>

          <details className="group">
            <summary className="cursor-pointer text-[11px] text-[#8A8A95] hover:text-gray-300">
              Or paste URLs manually
            </summary>
            <div className="space-y-3 mt-3">
              <div>
                <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
                  Photo URLs — one per line
                </label>
                <textarea
                  value={photoUrlsText}
                  onChange={(e) => setPhotoUrlsText(e.target.value)}
                  className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-xs font-mono text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50 min-h-[120px]"
                  placeholder="https://…/photo1.jpg&#10;https://…/photo2.jpg"
                />
              </div>
              <div>
                <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
                  Video URLs — one per line
                </label>
                <textarea
                  value={videoUrlsText}
                  onChange={(e) => setVideoUrlsText(e.target.value)}
                  className="w-full bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-2 text-xs font-mono text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50 min-h-[70px]"
                  placeholder="https://…/film.mp4"
                />
              </div>
            </div>
          </details>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-[#2A2A3A]">
          <button onClick={close} disabled={saving || uploading} className="btn-ghost py-2 px-4 text-sm disabled:opacity-40">
            Cancel
          </button>
          <button
            onClick={save}
            disabled={saving || uploading}
            className="btn-gold py-2 px-4 text-sm flex items-center gap-2 disabled:opacity-40"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving…
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                {delivery ? 'Save' : 'Create'}
              </>
            )}
          </button>
        </div>
      </div>
    </>
  );
}
