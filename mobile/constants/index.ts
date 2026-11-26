import type { ServiceType, BookingStatus, PaymentStatus, DeliveryStatus } from '../types';

export const COLORS = {
  // Backgrounds — calmer near-black, warmer off-white text. Tightened from
  // the design pass: slightly darker bg, subtler hairlines, warm ivory text
  // instead of pure white.
  bg: '#0A0A0B',
  bgCard: '#141417',
  bgElevated: '#1B1B1F',
  bgElevatedHi: '#232328',
  bgInput: '#1B1B1F',
  bgOverlay: 'rgba(0,0,0,0.7)',

  // Brand (Gold) — muted, used sparingly
  accent: '#C9A84C',
  accentLight: '#E8C97A',
  accentDark: '#7A6428',
  accentBg: 'rgba(201,168,76,0.14)',
  accentBgSofter: 'rgba(201,168,76,0.05)',

  // Text — warm ivory, not pure white
  textPrimary: '#F5F2EA',
  textSecondary: '#9D9BA4',
  textTertiary: '#65646D',
  textAccent: '#C9A84C',

  // Borders — hairlines + slightly stronger variant
  border: 'rgba(255,255,255,0.07)',
  borderStrong: 'rgba(255,255,255,0.12)',
  borderLight: 'rgba(255,255,255,0.04)',

  // Status map
  statusPending: '#F59E0B',
  statusPendingBg: 'rgba(245,158,11,0.12)',
  statusConfirmed: '#3B82F6',
  statusConfirmedBg: 'rgba(59,130,246,0.12)',
  statusInProgress: '#10B981',
  statusInProgressBg: 'rgba(16,185,129,0.12)',
  statusCompleted: '#6366F1',
  statusCompletedBg: 'rgba(99,102,241,0.12)',
  statusDelivered: '#8B5CF6',
  statusDeliveredBg: 'rgba(139,92,246,0.12)',

  // Payment
  paid: '#10B981',
  paidBg: 'rgba(16,185,129,0.12)',
  unpaid: '#EF4444',
  unpaidBg: 'rgba(239,68,68,0.12)',
  requested: '#F59E0B',
  requestedBg: 'rgba(245,158,11,0.12)',

  // Functional — muted to match the calm palette (greens/reds dialled back)
  success: '#3E9D7C',
  successBg: 'rgba(62,157,124,0.10)',
  error: '#C95A4F',
  errorBg: 'rgba(201,90,79,0.10)',
  warning: '#D9A24A',
  warningBg: 'rgba(217,162,74,0.10)',
  info: '#5A8AC9',

  // Legacy aliases — kept so existing call-sites compile; values updated.
  primary: '#0A0A0B',
  secondary: '#121214',
  card: '#141417',
  cardElevated: '#1B1B1F',
  accentDim: '#7A6428',
  accentMuted: 'rgba(201,168,76,0.10)',
  gold: '#C9A84C',
  goldHover: '#E8C97A',
  textMuted: '#65646D',
  borderSubtle: 'rgba(255,255,255,0.06)',
  borderAccent: 'rgba(201,168,76,0.22)',
  inputBg: '#1B1B1F',
  inputBorder: 'rgba(255,255,255,0.08)',
  inputFocusBorder: 'rgba(201,168,76,0.4)',
  overlay: 'rgba(0,0,0,0.7)',
  gradient1: '#C9A84C',
  gradient2: '#E8C97A',
  shimmer: 'rgba(255, 255, 255, 0.03)',
};

export const FONTS = {
  heading: 'Outfit_700Bold',
  headingMedium: 'Outfit_600SemiBold',
  headingLight: 'Outfit_400Regular',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemiBold: 'Inter_600SemiBold',
  // Editorial serif used sparingly on premium moments (welcome line,
  // wedding hero, big-day countdown). Falls back to Outfit if Newsreader
  // hasn't loaded yet, then to system serif.
  // The old editorial serif read as dated on phones. These keys now map to
  // the modern display face so every former serif moment matches the app.
  serif: 'Outfit_600SemiBold',
  serifItalic: 'Outfit_400Regular',
  serifBold: 'Outfit_700Bold',
};

/**
 * Type scale with accessible floors. Our customers are often 45+, reading
 * outdoors on a mid-range phone, and are not confident readers of English.
 * Nothing the customer must read is allowed below `caption` (12.5), and
 * anything they must act on sits at `body` (15.5) or larger.
 */
export const TYPE = {
  hero: 30,
  title: 22,
  section: 18,
  bodyLg: 17,
  body: 15.5,
  bodySm: 14,
  caption: 12.5,
  /** Uppercase eyebrows / stat labels. Never used for instructions. */
  label: 12,
  button: 16.5,
};

/** Minimum tap target. Below this, shaky hands miss. */
export const TAP_MIN = 52;

/**
 * Cap dynamic type so labels and buttons on iPhone SE still fit. Body copy
 * can grow further because those screens use wrapping ScrollViews.
 */
export const MAX_FONT_SCALE = 1.35;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const RADIUS = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  full: 9999,
};

export const SHADOWS = {
  // Flat, modern surfaces: depth comes from tone, not heavy drop shadows.
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 2,
  },
  accent: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 2,
  },
};

/**
 * Fallbacks for the "call the studio" escape hatch. The live values come from
 * the `settings/studio` doc the admin edits; these keep the button working if
 * that doc has not been created yet.
 */
export const STUDIO_FALLBACK = {
  name: '24 Moments',
  phone: process.env.EXPO_PUBLIC_STUDIO_PHONE ?? '',
  whatsapp: process.env.EXPO_PUBLIC_STUDIO_WHATSAPP ?? '',
  hours: 'Every day, 9 AM to 8 PM',
};

export const LEGAL_URLS = {
  deleteAccount: 'https://admin.team24momentsphotography.in/delete-account',
  privacy: 'https://admin.team24momentsphotography.in/privacy',
  terms: 'https://admin.team24momentsphotography.in/terms',
};

export const ASYNC_STORAGE_KEYS = {
  notifications: 'team24_notifications',
  notificationFlags: 'team24_notification_flags',
  activeWorkLogId: 'team24_active_worklog',
  activeBookingId: 'team24_active_booking',
};

export const MAX_NOTIFICATIONS = 50;

export const SERVICE_LABELS: Record<string, string> = {
  wedding: 'Wedding',
  portrait: 'Portrait',
  event: 'Event',
  corporate: 'Corporate',
  maternity: 'Maternity',
  newborn: 'Newborn',
  other: 'Other',
};

// ─────────────────────────────────────────────────────────────
// Legacy typed exports — auto fallback bindings
// ─────────────────────────────────────────────────────────────

export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
 birthday_pre_shoot: 'Birthday pre-shoot', birthday_shoot: 'Birthday shoot', cradle_shoot: 'Cradle shoot',
  wedding: 'Wedding Photography',
  portrait: 'Portrait Session',
  event: 'Event Coverage',
  corporate: 'Corporate Photography',
  maternity: 'Maternity Shoot',
  newborn: 'Newborn Photography',
  other: 'Custom Session',
};

export const SERVICE_TYPE_DESCRIPTIONS: Record<ServiceType, string> = {
 birthday_pre_shoot: 'Birthday pre-shoot', birthday_shoot: 'Birthday shoot', cradle_shoot: 'Cradle shoot',
  wedding: 'Capture every magical moment of your special day with cinematic elegance.',
  portrait: 'Professional portrait sessions that reveal your authentic self.',
  event: 'Complete coverage for birthdays, parties, and celebrations.',
  corporate: 'Polished headshots and corporate event documentation.',
  maternity: 'Beautiful, intimate maternity portraits celebrating new beginnings.',
  newborn: 'Gentle, artistic newborn photography for precious first moments.',
  other: 'Custom photography tailored to your unique vision.',
};

export const STATUS_COLORS: Record<BookingStatus, string> = {
  pending: '#F59E0B',
  confirmed: '#3B82F6',
  in_progress: '#10B981',
  completed: '#6366F1',
  delivered: '#8B5CF6',
  declined: '#EF4444',
  cancelled: '#6B7280',
};

export const STATUS_LABELS: Record<BookingStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  in_progress: 'In Progress',
  completed: 'Completed',
  delivered: 'Delivered',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

export const PAYMENT_STATUS_COLORS: Record<PaymentStatus, string> = {
  unpaid: '#EF4444',
  requested: '#F59E0B',
  paid: '#10B981',
  failed: '#EF4444',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'Payment Pending',
  requested: 'Payment Due',
  paid: 'Paid',
  failed: 'Payment Failed',
};

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  pending: 'Pending',
  uploaded: 'Uploaded',
  released: 'Released',
};

export const STATUS_STEP_MAP: Record<BookingStatus, number> = {
  pending: 1,
  confirmed: 2,
  in_progress: 3,
  completed: 4,
  delivered: 5,
  declined: 0,
  cancelled: 0,
};

export const TIMELINE_STEPS = [
  { step: 1, label: 'Pending' },
  { step: 2, label: 'Confirmed' },
  { step: 3, label: 'In Progress' },
  { step: 4, label: 'Completed' },
  { step: 5, label: 'Photos Ready' },
];

// Utility functions
export function formatPrice(paise: number | null): string {
  if (paise == null || !Number.isFinite(paise)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(date: Date): string {
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatDateTime(date: Date): string {
  return `${formatDate(date)} at ${formatTime(date)}`;
}

export function timeAgo(dateString: string | null | undefined): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(date);
}

export const GPS_INTERVAL_MS = 60000;

import type { WeddingEventType, WeddingEventStatus, WeddingStatus } from '../types';

export const WEDDING_EVENT_FULL_LABELS: Record<WeddingEventType, string> = {
pre_wedding_shoot: 'Pre-wedding',bachelor_party: 'Bachelor party',bride_to_be: 'Bride-to-be',groom_to_be: 'Groom-to-be',formalities: 'Formalities',pre_reception: 'Pre-reception',vratham: 'Vratham',
  engagement: 'Engagement',
  haldi: 'Haldi',
  mehendi: 'Mehendi',
  sangeet: 'Sangeet',
  wedding: 'Wedding Ceremony',
  reception: 'Reception',
  post_wedding_shoot: 'Post-Wedding Shoot',
  other: 'Other Event',
};

export const WEDDING_EVENT_ICONS: Record<WeddingEventType, string> = {
pre_wedding_shoot: 'camera-outline',bachelor_party: 'camera-outline',bride_to_be: 'camera-outline',groom_to_be: 'camera-outline',formalities: 'camera-outline',pre_reception: 'camera-outline',vratham: 'camera-outline',
  engagement: 'diamond-outline',
  haldi: 'flower-outline',
  mehendi: 'color-palette-outline',
  sangeet: 'musical-notes-outline',
  wedding: 'heart-outline',
  reception: 'wine-outline',
  post_wedding_shoot: 'camera-outline',
  other: 'calendar-outline',
};

export const WEDDING_STATUS_LABELS: Record<WeddingStatus, string> = {
  inquiry: 'Inquiry Received',
  quotation_sent: 'Quotation Ready',
  quotation_accepted: 'Quotation Accepted',
  advance_pending: 'Advance Due',
  active: 'Active',
  completed: 'Completed',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const WEDDING_STATUS_COLORS: Record<WeddingStatus, string> = {
  inquiry: '#F59E0B',
  quotation_sent: '#C9A84C',
  quotation_accepted: '#3B82F6',
  advance_pending: '#C9A84C',
  active: '#10B981',
  completed: '#6366F1',
  delivered: '#8B5CF6',
  cancelled: '#6B7280',
};

export const WEDDING_EVENT_STATUS_LABELS: Record<WeddingEventStatus, string> = {
  scheduled: 'Scheduled',
  team_assigned: 'Team Assigned',
  in_progress: 'In Progress',
  completed: 'Completed',
  delivered: 'Delivered',
};
