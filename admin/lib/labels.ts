import { PROGRESS_STAGE_LABELS, ALBUM_STAGE_LABELS, DISK_DELIVERY_STAGE_LABELS } from '@/types';

/**
 * One place that turns stored values (snake_case enums) into words the studio
 * owner reads. Unknown values fall back to sentence case instead of raw keys.
 */
const EXTRA_LABELS: Record<string, string> = {
  not_requested: 'Not requested yet',
  requested: 'Requested',
  paid: 'Paid',
  unpaid: 'Not paid',
  partially_paid: 'Part paid',
  scheduled: 'Scheduled',
  team_assigned: 'Team assigned',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  draft: 'Not sent yet',
  sent: 'Sent',
  accepted: 'Accepted',
  rejected: 'Changes requested',
  revised: 'Revised',
  freelance: 'Freelancer fee',
  salary: 'Salary',
  travel: 'Travel',
};

const ALL_LABELS: Record<string, string> = {
  ...EXTRA_LABELS,
  ...(DISK_DELIVERY_STAGE_LABELS as Record<string, string>),
  ...(ALBUM_STAGE_LABELS as Record<string, string>),
  ...(PROGRESS_STAGE_LABELS as Record<string, string>),
};

export function humanize(value: unknown): string {
  if (value == null || value === '') return '—';
  const key = String(value);
  if (ALL_LABELS[key]) return ALL_LABELS[key];
  const words = key.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
