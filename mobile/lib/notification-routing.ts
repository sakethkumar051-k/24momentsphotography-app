import type { Href } from 'expo-router';
import type { ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';

import { COLORS } from '../constants';

type IonName = ComponentProps<typeof Ionicons>['name'];

export type NotificationVisual = {
  icon: IonName;
  iconColor: string;
  bg: string;
};

export function coerceNotifData(
  raw?: Record<string, string> | null,
): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v == null) continue;
    out[k] = String(v);
  }
  return out;
}

function ids(data: Record<string, string>) {
  const weddingId =
    data.weddingId ||
    (data.parentType === 'wedding' ? data.parentId : '') ||
    '';
  const bookingId =
    data.bookingId ||
    (data.parentType === 'booking' ? data.parentId : '') ||
    '';
  return {
    type: data.type || '',
    weddingId,
    bookingId,
    eventId: data.eventId || data.weddingEventId || '',
    assignmentId: data.assignmentId || '',
  };
}

/** Icon + colour for every notification type we emit. */
export function getNotificationVisual(type?: string): NotificationVisual {
  switch (type) {
    case 'studio_message':
    case 'customer_message':
      return { icon: 'chatbubbles', iconColor: '#1a1408', bg: COLORS.accent };
    case 'payment_request':
    case 'payment_confirmed':
    case 'payment_received':
    case 'quotation_sent':
    case 'quotation_accepted':
    case 'quotation_rejected':
    case 'installment_requested':
    case 'installment_paid':
    case 'advance_requested':
    case 'advance_paid':
    case 'discount_applied':
      return {
        icon: 'cash-outline',
        iconColor: '#B8960C',
        bg: 'rgba(245, 158, 11, 0.15)',
      };
    case 'photos_ready':
      return { icon: 'camera', iconColor: '#FFFFFF', bg: '#8B5CF6' };
    case 'job_assigned':
    case 'work_assigned':
    case 'event_assigned':
    case 'work_status':
      return { icon: 'briefcase', iconColor: '#FFFFFF', bg: '#3B82F6' };
    case 'booking_confirmed':
    case 'booking_status':
    case 'booking_declined':
    case 'booking_created':
    case 'event_progress':
    case 'session_in_progress':
    case 'wedding_inquiry':
      return { icon: 'calendar', iconColor: '#FFFFFF', bg: '#6366F1' };
    case 'job_completed':
      return { icon: 'checkmark-circle', iconColor: '#FFFFFF', bg: '#10B981' };
    case 'change_request':
    case 'change_request_resolved':
      return { icon: 'swap-horizontal', iconColor: '#FFFFFF', bg: '#D89D5C' };
    case 'certificate_ready':
      return { icon: 'ribbon', iconColor: '#FFFFFF', bg: '#C9A84C' };
    default:
      return { icon: 'notifications', iconColor: '#FFFFFF', bg: '#1A1A26' };
  }
}

export function hrefForNotification(
  role: string | undefined,
  raw?: Record<string, string> | null,
): Href {
  const data = coerceNotifData(raw);
  const { type, weddingId, bookingId, eventId, assignmentId } = ids(data);
  const isChat = type === 'studio_message' || type === 'customer_message';

  if (role === 'customer') {
    // Event crew chat is studio-only; the customer's chat for that wedding is
    // the wedding studio thread (routing back to Alerts would be a no-op).
    if (isChat && weddingId && eventId) return `/(customer)/wedding/${weddingId}/chat`;
    if (isChat && weddingId) return `/(customer)/wedding/${weddingId}/chat`;
    if (isChat && bookingId) return `/(customer)/booking/${bookingId}/chat`;
    if (weddingId) return `/(customer)/wedding/${weddingId}`;
    if (bookingId) return `/(customer)/booking/${bookingId}`;
    return '/(customer)/notifications';
  }

  if (role === 'admin') {
    if (isChat && weddingId && eventId) {
      return `/(admin)/crew-chat/${weddingId}/${eventId}`;
    }
    if (weddingId) return `/(admin)/wedding/${weddingId}`;
    if (bookingId) return `/(admin)/booking/${bookingId}`;
    if (type === 'work_assigned' || type === 'job_assigned' || type === 'event_assigned') {
      return '/(admin)/live';
    }
    return '/(admin)/notifications';
  }

  // Crew
  if (type === 'certificate_ready') return '/(photographer)/certificates';
  // Task notifications go to the task list: editors and other non-shooting
  // crew cannot read the booking/event the task belongs to.
  if (!isChat && (assignmentId || type === 'work_assigned' || type === 'work_status')) {
    return '/(photographer)/assignments';
  }
  if (isChat && weddingId && eventId) {
    return `/(photographer)/wedding-event/${weddingId}/${eventId}/chat`;
  }
  if (weddingId && eventId) {
    return `/(photographer)/wedding-event/${weddingId}/${eventId}`;
  }
  if (weddingId) return '/(photographer)/assignments';
  if (bookingId) return `/(photographer)/job/${bookingId}`;
  if (type === 'work_assigned' || type === 'job_assigned' || type === 'event_assigned') {
    return '/(photographer)/assignments';
  }
  return '/(photographer)/notifications';
}

/** Skip the in-app drop-down when the user is already looking at this item. */
export function alreadyOnNotificationTarget(
  pathname: string,
  raw?: Record<string, string> | null,
): boolean {
  if (pathname.includes('/notifications')) return true;
  const data = coerceNotifData(raw);
  const { type, weddingId, bookingId, eventId } = ids(data);
  const isChat = type === 'studio_message' || type === 'customer_message';
  if (isChat && weddingId && eventId) {
    return (
      pathname.includes(
        `/wedding-event/${weddingId}/${eventId}/chat`,
      ) || pathname.includes(`/crew-chat/${weddingId}/${eventId}`)
    );
  }
  if (isChat && weddingId && pathname.includes(`/wedding/${weddingId}/chat`)) {
    return true;
  }
  if (isChat && bookingId && pathname.includes(`/booking/${bookingId}/chat`)) {
    return true;
  }
  if (!isChat && weddingId && eventId) {
    return pathname.includes(`/wedding-event/${weddingId}/${eventId}`);
  }
  if (!isChat && weddingId && pathname.includes(`/wedding/${weddingId}`)) {
    return true;
  }
  if (!isChat && bookingId && pathname.includes(`/booking/${bookingId}`)) {
    return true;
  }
  if (!isChat && bookingId && pathname.includes(`/job/${bookingId}`)) {
    return true;
  }
  return false;
}
