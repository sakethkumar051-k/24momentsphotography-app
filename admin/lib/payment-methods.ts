/**
 * Studio-collected money. The app no longer takes online payments — staff
 * record cash when it arrives at the studio or venue.
 */
export const OFFLINE_METHODS = ['cash'] as const;

export type OfflineMethod = (typeof OFFLINE_METHODS)[number];

export const OFFLINE_METHOD_LABELS: Record<OfflineMethod, string> = {
  cash: 'Cash',
};
