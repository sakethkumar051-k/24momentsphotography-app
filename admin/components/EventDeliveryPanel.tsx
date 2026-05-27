'use client';

import { useEffect, useState } from 'react';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  updateDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';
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
  const parentId = `${weddingId}__${eventId}`;

  useEffect(() => {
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
        setLoading(false);
      },
    );
    return () => unsub();
  }, [parentId]);

  async function release() {
    if (!delivery) return;
    if (
      !window.confirm(
        'Release these photos to the customer?\n\nThey will be visible immediately.',
      )
    )
      return;
    try {
      await updateDoc(doc(clientDb, 'deliveries', delivery.id), {
        released: true,
        releasedAt: serverTimestamp(),
      });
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
      await updateDoc(doc(clientDb, 'deliveries', delivery.id), {
        released: false,
        releasedAt: null,
      });
      onToast('Photos unreleased', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not unrelease';
      onToast(msg, 'error');
    }
  }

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
  const [saving, setSaving] = useState(false);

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
    setSaving(true);
    try {
      const photoUrls = parseUrls(photoUrlsText);
      const videoUrls = parseUrls(videoUrlsText);
      if (delivery) {
        await updateDoc(doc(clientDb, 'deliveries', delivery.id), {
          photoUrls,
          videoUrls,
          photoCount: photoUrls.length,
          // We don't track sizes here since URLs are pre-uploaded.
        });
      } else {
        await addDoc(collection(clientDb, 'deliveries'), {
          weddingId,
          weddingEventId: eventId,
          parentType: 'weddingEvent',
          parentId,
          photoUrls,
          thumbnailUrls: photoUrls,
          videoUrls,
          r2Keys: [],
          photoCount: photoUrls.length,
          totalSizeBytes: 0,
          released: false,
          uploadedAt: serverTimestamp(),
          releasedAt: null,
          uploadedByAdminId: adminUid,
        });
      }
      onSaved();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      onError(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/60 z-50 animate-fade-in"
        onClick={onClose}
      />
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[60] w-full max-w-md bg-[#0D0D14] border border-[#2A2A3A] rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between px-5 h-14 border-b border-[#2A2A3A]">
          <h3 className="text-sm font-semibold text-white">
            {delivery ? 'Edit deliverables' : 'Add deliverables'}
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded hover:bg-white/10 text-gray-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-[11px] text-gray-500">
            Paste one URL per line. Upload photos to R2 first; this panel just
            stores the URLs the customer will see.
          </p>
          <div>
            <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
              Photo URLs
            </label>
            <textarea
              value={photoUrlsText}
              onChange={(e) => setPhotoUrlsText(e.target.value)}
              className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 text-xs font-mono text-white placeholder:text-gray-500 outline-none focus:border-gold/50 min-h-[140px]"
              placeholder="https://…/photo1.jpg&#10;https://…/photo2.jpg"
            />
          </div>
          <div>
            <label className="text-[11px] text-gray-500 uppercase tracking-wider mb-1 block">
              Video URLs (optional)
            </label>
            <textarea
              value={videoUrlsText}
              onChange={(e) => setVideoUrlsText(e.target.value)}
              className="w-full bg-[#12121A] border border-[#2A2A3A] rounded-lg px-3 py-2 text-xs font-mono text-white placeholder:text-gray-500 outline-none focus:border-gold/50 min-h-[80px]"
              placeholder="https://…/film.mp4"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-[#2A2A3A]">
          <button onClick={onClose} className="btn-ghost py-2 px-4 text-sm">
            Cancel
          </button>
          <button
            onClick={save}
            disabled={saving}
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
