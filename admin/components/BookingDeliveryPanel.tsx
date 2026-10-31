'use client';

import { useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  runTransaction,
  where,
} from 'firebase/firestore';
import { clientDb } from '@/lib/firebase-client';
import { useAdminAuthUid } from '@/hooks/useAdminAuthUid';
import MediaUploader from '@/components/MediaUploader';
import { callFn } from '@/lib/call-fn';
import type { DeliveryDocument } from '@/types';
import { CheckCircle2, EyeOff, ImagePlus, Loader2, Send } from 'lucide-react';

interface Props {
  bookingId: string;
  /** Gate release on payment, matching the previous behaviour. */
  paymentCleared: boolean;
  onToast: (msg: string, type: 'success' | 'error') => void;
}

/**
 * Upload and release photos for a non-wedding booking.
 *
 * The release button used to require `deliveryStatus === 'uploaded'`, but no
 * screen ever set that value, so booking photos could never reach the customer.
 * Uploading here creates the delivery document and moves the booking into
 * `uploaded`, which is what unlocks release.
 */
export default function BookingDeliveryPanel({
  bookingId,
  paymentCleared,
  onToast,
}: Props) {
  const adminUid = useAdminAuthUid();
  const [delivery, setDelivery] = useState<DeliveryDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const pendingDeliveryRef = useRef<ReturnType<typeof doc> | null>(null);

  useEffect(() => {
    setLoading(true); setLoadError(false);
    const unsub = onSnapshot(
      query(
        collection(clientDb, 'deliveries'),
        where('bookingId', '==', bookingId),
      ),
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
        console.warn('booking delivery listener', err);
        setLoadError(true);
        setLoading(false);
      },
    );
    return () => unsub();
  }, [bookingId, loadAttempt]);

  async function handleUploaded(photoUrls: string[], videoUrls: string[], keys: string[], bytes: number) {
    if (!adminUid) {
      onToast('Not signed in', 'error');
      return;
    }
    setWorking(true);
    try {
      const ref = delivery ? doc(clientDb, 'deliveries', delivery.id) : (pendingDeliveryRef.current ||= doc(collection(clientDb, 'deliveries')));
      const alreadyReleased = await runTransaction(clientDb, async tx => {
        const [current, parent] = await Promise.all([tx.get(ref), tx.get(doc(clientDb, 'bookings', bookingId))]);
        if (!parent.exists() || parent.data().personalDataDeletedAt || ['cancelled', 'declined'].includes(parent.data().status)) throw new Error('This booking is no longer available for photo uploads.');
        const old = current.exists() ? current.data() : {};
        const photos = Array.from(new Set([...(old.photoUrls ?? []), ...photoUrls]));
        const videos = Array.from(new Set([...(old.videoUrls ?? []), ...videoUrls]));
        const oldKeys: string[] = old.r2Keys ?? [];
        tx.set(ref, {
          bookingId, parentType: 'booking', parentId: bookingId,
          photoUrls: photos, thumbnailUrls: photos, videoUrls: videos,
          r2Keys: Array.from(new Set([...oldKeys, ...keys])), photoCount: photos.length,
          totalSizeBytes: (old.totalSizeBytes ?? 0) + (keys.some(key => !oldKeys.includes(key)) ? bytes : 0),
          ...(!current.exists() ? { released: false, uploadedAt: serverTimestamp(), releasedAt: null, uploadedByAdminId: adminUid } : {}),
        }, { merge: true });
        tx.update(doc(clientDb, 'bookings', bookingId), { deliveryStatus: old.released ? 'released' : 'uploaded', updatedAt: serverTimestamp() });
        return old.released === true;
      });

      onToast(
        `${photoUrls.length + videoUrls.length} file(s) added. ${alreadyReleased ? 'Visible in the released gallery.' : 'Not visible to the customer until you release.'}`,
        'success',
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not save the upload',
        'error',
      );
      throw err;
    } finally {
      setWorking(false);
    }
  }

  async function setReleased(released: boolean) {
    if (!delivery) return;
    const message = released
      ? 'Release these photos to the customer? They become visible immediately.'
      : 'Hide these photos from the customer? You can release again later.';
    if (!window.confirm(message)) return;

    setWorking(true);
    try {
      await callFn('setDeliveryReleased', { deliveryId: delivery.id, released });
      onToast(
        released ? 'Photos released to the customer' : 'Photos hidden again',
        'success',
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not update the delivery',
        'error',
      );
    } finally {
      setWorking(false);
    }
  }

  const photoCount = delivery?.photoUrls?.length ?? 0;
  const videoCount = delivery?.videoUrls?.length ?? 0;
  const released = delivery?.released === true;

  return (
    <div className="space-y-3">
      {loadError ? <div role="alert" className="text-sm text-red-300">Could not load the gallery. <button type="button" className="underline" onClick={() => setLoadAttempt(value => value + 1)}>Try again</button></div> : loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : (
        <>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-gray-400">
              {photoCount} photo{photoCount === 1 ? '' : 's'}
              {videoCount > 0 &&
                ` · ${videoCount} video${videoCount === 1 ? '' : 's'}`}
            </span>
            <span
              className={
                released ? 'text-emerald-400 ml-auto' : 'text-amber-400 ml-auto'
              }
            >
              {released ? '✓ Released' : 'Not yet visible to customer'}
            </span>
          </div>

          {released && <p className="text-sm text-amber-200">This gallery is already released. Newly added files become visible to the customer.</p>}
          <MediaUploader
            keyPrefix={`bookings/${bookingId}`}
            onUploaded={({ photoUrls, videoUrls, keys, totalBytes }) =>
              handleUploaded(photoUrls, videoUrls, keys, totalBytes)
            }
          />

          {photoCount + videoCount > 0 && (
            <div className="flex items-center gap-2">
              {released ? (
                <button
                  onClick={() => void setReleased(false)}
                  disabled={working}
                  className="btn-outline py-1.5 px-3 text-xs flex items-center gap-1.5 disabled:opacity-40"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  Hide from customer
                </button>
              ) : (
                <button
                  onClick={() => void setReleased(true)}
                  disabled={working || !paymentCleared}
                  title={
                    paymentCleared
                      ? undefined
                      : 'Collect the payment before releasing photos'
                  }
                  className="btn-gold py-1.5 px-3 text-xs flex items-center gap-1.5 disabled:opacity-40"
                >
                  {working ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Release to customer
                </button>
              )}
            </div>
          )}

          {!paymentCleared && photoCount > 0 && !released && (
            <p className="text-[11px] text-amber-400/80 flex items-center gap-1.5">
              <ImagePlus className="w-3 h-3" />
              Payment is still outstanding, so release is locked.
            </p>
          )}

          {released && (
            <p className="text-[11px] text-emerald-400/80 flex items-center gap-1.5">
              <CheckCircle2 className="w-3 h-3" />
              The customer can see and download these now.
            </p>
          )}
        </>
      )}
    </div>
  );
}
