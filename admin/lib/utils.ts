import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString('en-IN')}`;
}

export function formatDate(date: Date | { toDate: () => Date } | string): string {
  const d = typeof date === 'string'
    ? new Date(date)
    : date instanceof Date
      ? date
      : date.toDate();
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(date: Date | { toDate: () => Date } | string): string {
  const d = typeof date === 'string'
    ? new Date(date)
    : date instanceof Date
      ? date
      : date.toDate();
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function shortId(id: string): string {
  return id.slice(0, 8).toUpperCase();
}

export function bookingStatusColor(status: string): string {
  const map: Record<string, string> = {
    pending: 'badge-pending',
    confirmed: 'badge-confirmed',
    in_progress: 'badge-in-progress',
    completed: 'badge-completed',
    delivered: 'badge-delivered',
  };
  return map[status] || 'badge';
}

export function paymentStatusColor(status: string): string {
  const map: Record<string, string> = {
    unpaid: 'badge-unpaid',
    requested: 'badge-requested',
    paid: 'badge-paid',
    failed: 'badge-failed',
  };
  return map[status] || 'badge';
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}
