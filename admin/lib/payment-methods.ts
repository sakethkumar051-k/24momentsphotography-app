/**
 * Studio-collected money. The app takes no online payments — staff record
 * cash or a UPI transfer after it reaches the studio's account.
 */
export const OFFLINE_METHODS = ['cash', 'upi'] as const;

export type OfflineMethod = (typeof OFFLINE_METHODS)[number];

export const OFFLINE_METHOD_LABELS: Record<OfflineMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
};
