import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';

import { db } from '../lib/firebase';
import { useAuth } from './useAuth';
import { serviceTypeLabel } from '../lib/serviceTypeLabel';
import {
  bookingNextStep,
  nextStepUrgency,
  weddingNextStep,
  type BookingNextStep,
} from '../lib/nextStep';
import type {
  BookingDocument,
  InstallmentDocument,
  WeddingDocument,
} from '../types';

export interface MoneyProgress {
  totalPaise: number;
  paidPaise: number;
  /** 0–100, floored at 0 and capped at 100. */
  paidPct: number;
}

export interface WeddingSummary {
  wedding: WeddingDocument;
  money: MoneyProgress;
  /** Null until the advance is paid — events are locked before that. */
  eventsTotal: number | null;
  eventsDone: number | null;
  step: BookingNextStep;
}

export interface BookingSummary {
  booking: BookingDocument;
  money: MoneyProgress;
  step: BookingNextStep;
}

export interface TopAction {
  step: BookingNextStep;
  /** Where tapping the action should take the customer. */
  href: string;
  /** Short human label for whose action this is, e.g. "Wedding" or "Portrait". */
  contextLabel: string;
}

export interface CustomerSummary {
  weddings: WeddingSummary[];
  bookings: BookingSummary[];
  activeWedding: WeddingSummary | null;
  activeBookings: BookingSummary[];
  topAction: TopAction | null;
  /** True when the customer has nothing at all — drives the first-run screen. */
  isNewCustomer: boolean;
}

function progressOf(
  totalPaise: number | null | undefined,
  advancePaidPaise: number | null | undefined,
  installments: InstallmentDocument[],
): MoneyProgress {
  const total = totalPaise ?? 0;
  const installmentsPaid = installments
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + (i.amount ?? 0), 0);
  const paid = (advancePaidPaise ?? 0) + installmentsPaid;
  const paidPct =
    total > 0 ? Math.max(0, Math.min(100, Math.round((paid / total) * 100))) : 0;
  return { totalPaise: total, paidPaise: paid, paidPct };
}

// 'completed' weddings still owe photos and album, so they stay active.
const WEDDING_CLOSED = new Set(['delivered', 'cancelled']);
const BOOKING_CLOSED = new Set(['delivered', 'declined', 'cancelled']);

async function fetchInstallments(
  field: 'weddingId' | 'bookingId',
  parentId: string,
): Promise<InstallmentDocument[]> {
  const snap = await getDocs(
    query(collection(db, 'installments'), where(field, '==', parentId)),
  );
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as InstallmentDocument);
}

async function fetchEventCounts(
  weddingId: string,
): Promise<{ total: number; done: number }> {
  const snap = await getDocs(collection(db, 'weddings', weddingId, 'events'));
  const done = snap.docs.filter((d) => {
    const status = (d.data() as { status?: string }).status;
    return status === 'completed' || status === 'delivered';
  }).length;
  return { total: snap.size, done };
}

/**
 * Everything the customer's home screen needs, from real documents. Replaces
 * the hardcoded hero stats the home screen used to show every customer.
 *
 * Reads are deliberately shallow — the most recent weddings and bookings only,
 * with per-parent installment lookups limited to records that are still open.
 */
export function useCustomerSummary() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  const result = useQuery<CustomerSummary>({
    queryKey: ['customerSummary', uid],
    enabled: !!uid,
    staleTime: 30_000,
    queryFn: async (): Promise<CustomerSummary> => {
      const [weddingSnap, bookingSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'weddings'),
            where('customerId', '==', uid),
            orderBy('createdAt', 'desc'),
            limit(20),
          ),
        ),
        getDocs(
          query(
            collection(db, 'bookings'),
            where('customerId', '==', uid),
            orderBy('createdAt', 'desc'),
            limit(20),
          ),
        ),
      ]);

      const weddingDocs = weddingSnap.docs.map(
        (d) => ({ id: d.id, ...d.data() }) as WeddingDocument,
      );
      const bookingDocs = bookingSnap.docs.map(
        (d) => ({ id: d.id, ...d.data() }) as BookingDocument,
      );

      // Start both groups together: booking payment summaries do not depend on
      // the wedding installment/event requests completing first.
      const weddingsPromise: Promise<WeddingSummary[]> = Promise.all(
        weddingDocs.map(async (wedding) => {
          const [installments, counts] = await Promise.all([
            fetchInstallments('weddingId', wedding.id),
            wedding.advance?.status === 'paid'
              ? fetchEventCounts(wedding.id).catch(() => null)
              : Promise.resolve(null),
          ]);
          const money = progressOf(
            wedding.quotation?.totalAmount,
            wedding.advance?.status === 'paid'
              ? wedding.advance?.paidAmount ?? wedding.advance?.amount
              : 0,
            installments,
          );
          const eventsTotal = counts?.total ?? null;
          const eventsDone = counts?.done ?? null;
          return {
            wedding,
            money,
            eventsTotal,
            eventsDone,
            step: weddingNextStep(wedding, { installments }),
          };
        }),
      );

      const bookingsPromise: Promise<BookingSummary[]> = Promise.all(
        bookingDocs.map(async (booking) => {
          const installments = await fetchInstallments('bookingId', booking.id);
          const money = progressOf(
            booking.quotation?.totalAmount ?? booking.price,
            booking.advance?.status === 'paid'
              ? booking.advance?.paidAmount ?? booking.advance?.amount
              : 0,
            installments,
          );
          return {
            booking,
            money,
            step: bookingNextStep(booking, {
              installments,
              hasRated: !!booking.rating,
              photosCount: 0,
            }),
          };
        }),
      );

      const [weddings, bookings] = await Promise.all([weddingsPromise, bookingsPromise]);

      const activeWedding =
        weddings.find((w) => !WEDDING_CLOSED.has(w.wedding.status)) ?? null;
      const activeBookings = bookings.filter(
        (b) => !BOOKING_CLOSED.has(b.booking.status),
      );

      const candidates: TopAction[] = [
        ...weddings.map((w) => ({
          step: w.step,
          href: `/(customer)/wedding/${w.wedding.id}`,
          contextLabel: `${w.wedding.brideName} & ${w.wedding.groomName}`,
        })),
        ...bookings.map((b) => ({
          step: b.step,
          href: `/(customer)/booking/${b.booking.id}`,
          contextLabel: b.booking.customLabel || serviceTypeLabel(b.booking.serviceType),
        })),
      ].filter((c) => c.step.action !== null);

      candidates.sort(
        (a, b) => nextStepUrgency(b.step) - nextStepUrgency(a.step),
      );

      return {
        weddings,
        bookings,
        activeWedding,
        activeBookings,
        topAction: candidates[0] ?? null,
        isNewCustomer: weddings.length === 0 && bookings.length === 0,
      };
    },
  });
  useFocusEffect(useCallback(() => {
    if (uid) void result.refetch();
  }, [uid, result.refetch]));
  return result;
}
