import { callFn } from './callFn';
import { log } from './log';
import { PROGRESS_STAGE_ORDER, type ProgressStage } from '../types';

export type WorkProgressTarget =
  | { kind: 'booking'; bookingId: string }
  | { kind: 'weddingEvent'; weddingId: string; eventId: string };

/**
 * The live-progress stage that should follow a crew member starting or
 * completing their work, or null when the timeline is already there (or
 * further). Never moves a delivered or cancelled job backwards.
 */
export function stageAfterWork(
  current: string | null | undefined,
  action: 'start' | 'complete',
  status?: string | null,
): ProgressStage | null {
  if (status === 'delivered' || status === 'cancelled' || status === 'declined') return null;
  const target: ProgressStage = action === 'start' ? 'shoot_in_progress' : 'shoot_complete';
  const currentIdx = PROGRESS_STAGE_ORDER.indexOf((current ?? 'preparing') as ProgressStage);
  return currentIdx < PROGRESS_STAGE_ORDER.indexOf(target) ? target : null;
}

/**
 * Best-effort: keep the live timeline in step with the job status after a
 * start/complete. The work itself is already saved, so a failure here is only
 * logged; the studio or crew can still move the stage by hand.
 */
export async function advanceProgressAfterWork(
  target: WorkProgressTarget,
  current: string | null | undefined,
  action: 'start' | 'complete',
  status?: string | null,
): Promise<ProgressStage | null> {
  const stage = stageAfterWork(current, action, status);
  if (!stage) return null;
  try {
    await callFn(
      'setProgressStage',
      target.kind === 'booking'
        ? { target: 'booking', bookingId: target.bookingId, stage }
        : { target: 'weddingEvent', weddingId: target.weddingId, eventId: target.eventId, stage },
    );
    return stage;
  } catch (err) {
    log.warn('progress stage sync after work failed', err);
    return null;
  }
}
