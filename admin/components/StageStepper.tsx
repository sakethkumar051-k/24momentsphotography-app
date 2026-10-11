'use client';

import { useState } from 'react';
import { callFn } from '@/lib/call-fn';
import {
  PROGRESS_STAGE_LABELS,
  PROGRESS_STAGE_ORDER,
  type Progress,
  type ProgressStage,
} from '@/types';
import { ChevronDown, Loader2, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

type Target =
  | { kind: 'booking'; bookingId: string }
  | { kind: 'weddingEvent'; weddingId: string; eventId: string };

interface Props {
  progress: Progress | null | undefined;
  target: Target;
  onToast: (msg: string, type: 'success' | 'error') => void;
  nativePicker?: boolean;
  onUpdated?: () => void;
}

function nextStage(stage: ProgressStage | undefined): ProgressStage | null {
  if (!stage) return PROGRESS_STAGE_ORDER[0];
  const i = PROGRESS_STAGE_ORDER.indexOf(stage);
  if (i < 0 || i >= PROGRESS_STAGE_ORDER.length - 1) return null;
  return PROGRESS_STAGE_ORDER[i + 1];
}

export function StageStepper({ progress, target, onToast, nativePicker = false, onUpdated }: Props) {
  const [updating, setUpdating] = useState(false);
  const [picker, setPicker] = useState(false);
  const current = progress?.stage;
  const next = nextStage(current);

  async function setStage(stage: ProgressStage) {
    setUpdating(true);
    setPicker(false);
    try {
      const payload =
        target.kind === 'booking'
          ? { target: 'booking', bookingId: target.bookingId, stage }
          : {
              target: 'weddingEvent',
              weddingId: target.weddingId,
              eventId: target.eventId,
              stage,
            };
      await callFn('setProgressStage', payload);
      onUpdated?.();
      onToast(`Stage set to "${PROGRESS_STAGE_LABELS[stage]}"`, 'success');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Could not update progress';
      onToast(msg, 'error');
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500 uppercase tracking-wider">
          Current
        </span>
        <span className="px-2 py-0.5 rounded text-[11px] bg-gold/15 text-gold">
          {current ? PROGRESS_STAGE_LABELS[current] : 'Not started'}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {next && (
          <button
            onClick={() => setStage(next)}
            disabled={updating}
            className="btn-gold py-1.5 px-3 text-xs flex items-center gap-1.5 disabled:opacity-40"
          >
            {updating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowRight className="w-3.5 h-3.5" />
            )}
            Advance to {PROGRESS_STAGE_LABELS[next]}
          </button>
        )}
        {nativePicker ? (
          <select
            aria-label="Set specific stage"
            value=""
            onChange={(event) => {
              if (event.target.value) void setStage(event.target.value as ProgressStage);
            }}
            disabled={updating}
            className="btn-outline max-w-full min-w-0 text-sm disabled:opacity-40"
          >
            <option value="">Set specific stage</option>
            {PROGRESS_STAGE_ORDER.map((stage) => (
              <option key={stage} value={stage}>{PROGRESS_STAGE_LABELS[stage]}</option>
            ))}
          </select>
        ) : <div className="relative">
          <button
            onClick={() => setPicker((p) => !p)}
            disabled={updating}
            className="btn-outline py-1.5 px-3 text-xs flex items-center gap-1.5 disabled:opacity-40"
          >
            Set specific stage
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          {picker && (
            <div className="absolute z-10 right-0 mt-1 min-w-[220px] bg-[#121214] border border-[#2A2A3A] rounded-lg shadow-xl py-1">
              {PROGRESS_STAGE_ORDER.map((s) => (
                <button
                  key={s}
                  onClick={() => setStage(s)}
                  className={cn(
                    'w-full text-left px-3 py-1.5 text-xs hover:bg-white/5 transition-colors',
                    s === current ? 'text-gold' : 'text-gray-300',
                  )}
                >
                  {PROGRESS_STAGE_LABELS[s]}
                </button>
              ))}
            </div>
          )}
        </div>}
      </div>

      {progress?.history && progress.history.length > 0 && (
        <details className="text-xs text-gray-500">
          <summary className="cursor-pointer hover:text-gray-300 transition-colors">
            History ({progress.history.length})
          </summary>
          <div className="mt-2 space-y-1 pl-2 border-l border-[#2A2A3A]">
            {progress.history
              .slice()
              .sort((a, b) => {
                const at = a.at?.toDate?.()?.getTime() ?? 0;
                const bt = b.at?.toDate?.()?.getTime() ?? 0;
                return bt - at;
              })
              .map((h, i) => (
                <p key={i} className="text-[11px]">
                  <span className="text-gray-300">
                    {PROGRESS_STAGE_LABELS[h.stage]}
                  </span>
                  {h.at?.toDate ? (
                    <span className="ml-2 text-gray-600">
                      {h.at.toDate().toLocaleString('en-IN', {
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
