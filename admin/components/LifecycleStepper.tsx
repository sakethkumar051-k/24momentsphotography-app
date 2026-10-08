'use client';

import { useEffect, useState } from 'react';
import { callFn } from '@/lib/call-fn';
import {
  ALBUM_STAGE_LABELS,
  ALBUM_STAGE_ORDER,
  DISK_DELIVERY_STAGE_LABELS,
  DISK_DELIVERY_STAGE_ORDER,
  type AlbumLifecycle,
  type AlbumStage,
  type DiskDeliveryLifecycle,
  type DiskDeliveryStage,
} from '@/types';
import { ChevronDown, Loader2, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

type Track = 'album' | 'diskDelivery';

type Target =
  | { kind: 'booking'; bookingId: string }
  | { kind: 'weddingEvent'; weddingId: string; eventId: string };

interface Props {
  track: Track;
  lifecycle: AlbumLifecycle | DiskDeliveryLifecycle | null | undefined;
  target: Target;
  onToast: (msg: string, type: 'success' | 'error') => void;
}

function nextStage(track: Track, current: string | undefined): string | null {
  const order =
    track === 'album' ? ALBUM_STAGE_ORDER : DISK_DELIVERY_STAGE_ORDER;
  if (!current) return order[0];
  const i = order.indexOf(current as never);
  if (i < 0 || i >= order.length - 1) return null;
  return order[i + 1];
}

export function LifecycleStepper({
  track,
  lifecycle,
  target,
  onToast,
}: Props) {
  const [updating, setUpdating] = useState(false);
  const [savingTracking, setSavingTracking] = useState(false);
  const [picker, setPicker] = useState(false);
  const [tracking, setTracking] = useState<string>(
    lifecycle?.trackingNumber ?? '',
  );
  const [savedTracking, setSavedTracking] = useState(lifecycle?.trackingNumber ?? '');
  useEffect(() => {
    const persisted = lifecycle?.trackingNumber ?? '';
    setTracking(persisted);
    setSavedTracking(persisted);
  }, [lifecycle?.trackingNumber]);
  const trackingDirty = tracking.trim() !== savedTracking.trim();
  const labels =
    track === 'album' ? ALBUM_STAGE_LABELS : DISK_DELIVERY_STAGE_LABELS;
  const order =
    track === 'album' ? ALBUM_STAGE_ORDER : DISK_DELIVERY_STAGE_ORDER;
  const current = lifecycle?.stage as string | undefined;
  const next = nextStage(track, current);

  async function setStage(stage: string) {
    setUpdating(true);
    setPicker(false);
    try {
      const payload: Record<string, unknown> =
        target.kind === 'booking'
          ? { target: 'booking', bookingId: target.bookingId, track, stage }
          : {
              target: 'weddingEvent',
              weddingId: target.weddingId,
              eventId: target.eventId,
              track,
              stage,
            };
      await callFn('setLifecycleStage', payload);
      onToast(`${track === 'album' ? 'Album' : 'Disk'} → ${labels[stage as keyof typeof labels] ?? stage}`, 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not update lifecycle';
      onToast(msg, 'error');
    } finally {
      setUpdating(false);
    }
  }

  async function saveTracking(value: string) {
    const normalized = value.trim();
    setSavingTracking(true);
    try {
      const payload = target.kind === 'booking'
        ? { target: 'booking', bookingId: target.bookingId, track, trackingNumber: normalized }
        : {
            target: 'weddingEvent', weddingId: target.weddingId,
            eventId: target.eventId, track, trackingNumber: normalized,
          };
      await callFn('setTrackingNumber', payload);
      setTracking(normalized);
      setSavedTracking(normalized);
      onToast(normalized ? 'Tracking saved' : 'Tracking cleared', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save tracking', 'error');
    } finally {
      setSavingTracking(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500 uppercase tracking-wider">
          Current
        </span>
        <span className="px-2 py-0.5 rounded text-[11px] bg-gold/15 text-gold">
          {current
            ? (labels[current as keyof typeof labels] ?? current)
            : 'Not started'}
        </span>
      </div>

      {(track === 'diskDelivery' || track === 'album') && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            aria-label={track === 'album' ? 'Album tracking number' : 'Disk tracking number'}
            maxLength={100}
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
            placeholder={
              track === 'album'
                ? 'Album tracking # (optional)'
                : 'Courier tracking # (optional)'
            }
            className="flex-1 bg-[#121214] border border-[#2A2A3A] rounded-lg px-3 py-1.5 text-xs text-[#F5F2EA] placeholder:text-gray-500 outline-none focus:border-gold/50"
          />
          <button
            type="button"
            onClick={() => saveTracking(tracking)}
            disabled={!trackingDirty || savingTracking}
            className="btn-outline py-1.5 px-3 text-xs disabled:opacity-40"
          >
            {savingTracking ? 'Saving…' : 'Save tracking'}
          </button>
          {!!savedTracking && (
            <button
              type="button"
              onClick={() => saveTracking('')}
              disabled={savingTracking}
              className="btn-outline py-1.5 px-3 text-xs disabled:opacity-40"
            >Clear</button>
          )}
        </div>
      )}

      {trackingDirty && (
        <p className="text-xs text-[#C9A84C]">Save or clear the tracking change before updating the stage.</p>
      )}

      <div className="flex flex-wrap gap-2">
        {next && (
          <button
            onClick={() => setStage(next)}
            disabled={updating || savingTracking || trackingDirty}
            className="btn-gold py-1.5 px-3 text-xs flex items-center gap-1.5 disabled:opacity-40"
          >
            {updating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowRight className="w-3.5 h-3.5" />
            )}
            Advance to {labels[next as keyof typeof labels] ?? next}
          </button>
        )}
        <div className="relative">
          <button
            onClick={() => setPicker((p) => !p)}
            disabled={updating || savingTracking || trackingDirty}
            className="btn-outline py-1.5 px-3 text-xs flex items-center gap-1.5 disabled:opacity-40"
          >
            Set specific stage
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          {picker && (
            <div className="absolute z-10 right-0 mt-1 min-w-[220px] bg-[#121214] border border-[#2A2A3A] rounded-lg shadow-xl py-1">
              {order.map((s) => (
                <button
                  key={s}
                  onClick={() => setStage(s)}
                  className={cn(
                    'w-full text-left px-3 py-1.5 text-xs hover:bg-white/5 transition-colors',
                    s === current ? 'text-gold' : 'text-gray-300',
                  )}
                >
                  {labels[s as keyof typeof labels] ?? s}
                </button>
              ))}
              {/* Allow setting "returned" for disk track (not in main order). */}
              {track === 'diskDelivery' && (
                <button
                  onClick={() => setStage('returned')}
                  className="w-full text-left px-3 py-1.5 text-xs hover:bg-white/5 text-gray-400 border-t border-[#2A2A3A]/60 mt-1 pt-2"
                >
                  Returned to studio
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {lifecycle?.history && lifecycle.history.length > 0 && (
        <details className="text-xs text-gray-500">
          <summary className="cursor-pointer hover:text-gray-300">
            History ({lifecycle.history.length})
          </summary>
          <div className="mt-2 space-y-1 pl-2 border-l border-[#2A2A3A]">
            {lifecycle.history
              .slice()
              .sort((a, b) => {
                const at =
                  (a.at as { toDate?: () => Date })?.toDate?.()?.getTime() ?? 0;
                const bt =
                  (b.at as { toDate?: () => Date })?.toDate?.()?.getTime() ?? 0;
                return bt - at;
              })
              .map((h, i) => (
                <p key={i} className="text-[11px]">
                  <span className="text-gray-300">
                    {labels[h.stage as keyof typeof labels] ?? h.stage}
                  </span>
                  {(h.at as { toDate?: () => Date })?.toDate ? (
                    <span className="ml-2 text-gray-600">
                      {(h.at as { toDate: () => Date })
                        .toDate()
                        .toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                    </span>
                  ) : null}
                </p>
              ))}
          </div>
        </details>
      )}
    </div>
  );
}

export type { AlbumStage, DiskDeliveryStage };
