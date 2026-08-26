import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  collection,
  query,
  where,
  getDocs,
  limit,
} from 'firebase/firestore';

import { db } from '../../lib/firebase';
import { useAuth } from '../../hooks/useAuth';
import {
  COLORS,
  FONTS,
  SERVICE_TYPE_LABELS,
  formatPrice,
} from '../../constants';
import type {
  BookingDocument,
  BookingStatus,
  PaymentStatus,
  ServiceType,
} from '../../types';
import { log } from '@/lib/log';

const SERVICE_ICON: Record<ServiceType, keyof typeof Ionicons.glyphMap> = {
  wedding: 'heart',
  portrait: 'camera-outline',
  event: 'sparkles-outline',
  corporate: 'briefcase-outline',
  maternity: 'flower-outline',
  newborn: 'happy-outline',
  other: 'image-outline',
};

interface StatusInfo {
  label: string;
  tone: 'green' | 'gold' | 'warn' | 'dim' | 'red';
}

function statusFor(b: BookingDocument): StatusInfo {
  if (b.status === 'in_progress') return { label: 'Live', tone: 'green' };
  if (b.status === 'declined') return { label: 'Declined', tone: 'red' };
  if (b.status === 'delivered') return { label: 'Delivered', tone: 'green' };
  if (b.status === 'completed') return { label: 'Completed', tone: 'green' };

  // V2 flow — quotation and advance drive what the customer must do next.
  const q = b.quotation?.status;
  if (q) {
    if (q === 'sent')
      return { label: b.advance?.status === 'paid' ? 'Confirmed' : 'Quote ready', tone: 'gold' };
    if (q === 'draft') return { label: 'Preparing quote', tone: 'dim' };
    if (q === 'rejected') return { label: 'Revising price', tone: 'warn' };
    // accepted
    if (b.advance?.status === 'requested')
      return { label: `Pay advance ${formatPrice(b.advance.amount ?? null)}`, tone: 'gold' };
    if (b.advance?.status === 'paid') return { label: 'Confirmed', tone: 'gold' };
  } else {
    const ps: PaymentStatus = b.paymentStatus;
    if (ps === 'requested')
      return { label: `Pay ${formatPrice(b.price ?? null)}`, tone: 'gold' };
    if (ps === 'failed') return { label: 'Payment failed', tone: 'red' };
  }

  if (b.status === 'confirmed') return { label: 'Confirmed', tone: 'gold' };
  return { label: 'Pending', tone: 'dim' };
}

function bookingDate(b: BookingDocument): Date {
  return b.eventDate?.toDate?.() ?? new Date();
}

function isLive(b: BookingDocument): boolean {
  return b.status === 'in_progress';
}

interface MonthGroup {
  key: string;
  label: string;
  items: BookingDocument[];
}

function groupByMonth(items: BookingDocument[]): MonthGroup[] {
  const m = new Map<string, MonthGroup>();
  for (const b of items) {
    const d = bookingDate(b);
    // Zero-pad the month so lexicographic key order matches calendar order.
    const key = `${d.getFullYear()}-${String(d.getMonth()).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric',
    });
    if (!m.has(key)) m.set(key, { key, label, items: [] });
    m.get(key)!.items.push(b);
  }
  return Array.from(m.values()).sort((a, b) => (a.key < b.key ? 1 : -1));
}

export default function CustomerBookingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [bookings, setBookings] = useState<BookingDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'completed'>('all');

  const fetchBookings = async () => {
    if (!user) return;
    try {
      // Equality on customerId + orderBy(eventDate) would need a composite
      // index that isn't in firestore.indexes.json — the query fails with
      // failed-precondition and previously rendered as "Nothing booked yet".
      // Fetch by equality only and sort client-side instead.
      const snap = await getDocs(
        query(
          collection(db, 'bookings'),
          where('customerId', '==', user.uid),
          limit(100),
        ),
      );
      const items = snap.docs.map(
        (d) => ({ id: d.id, ...d.data() }) as BookingDocument,
      );
      items.sort((a, b) => bookingDate(b).getTime() - bookingDate(a).getTime());
      setBookings(items);
      setError(null);
    } catch (err) {
      log.warn('bookings fetch failed', err);
      setError('Could not load your bookings. Pull down to retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchBookings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const filtered = useMemo(() => {
    if (filter === 'all') return bookings;
    if (filter === 'active') {
      return bookings.filter(
        (b) =>
          b.status !== 'completed' &&
          b.status !== 'delivered' &&
          // Declined requests are closed, not active.
          b.status !== 'declined',
      );
    }
    return bookings.filter(
      (b) => b.status === 'completed' || b.status === 'delivered',
    );
  }, [bookings, filter]);

  const groups = useMemo(() => groupByMonth(filtered), [filtered]);

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={COLORS.accent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle="light-content"
        backgroundColor="transparent"
        translucent
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: 140,
          paddingTop: Math.max(insets.top + 6, 48),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchBookings();
            }}
            tintColor={COLORS.accent}
          />
        }
      >
        {/* Header */}
        <View style={styles.headerBlock}>
          <Text style={styles.eyebrow}>Bookings</Text>
          <Text style={styles.heading}>On the calendar</Text>
        </View>

        {/* Filter tabs */}
        {bookings.length > 0 && (
          <View style={styles.filterRow}>
            {(['all', 'active', 'completed'] as const).map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => setFilter(f)}
                activeOpacity={0.85}
                style={[
                  styles.filterPill,
                  filter === f && styles.filterPillActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    filter === f && styles.filterPillTextActive,
                  ]}
                >
                  {f === 'all'
                    ? 'All'
                    : f === 'active'
                    ? 'Active'
                    : 'Completed'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {error ? (
          <View style={styles.filterEmpty}>
            <Text style={[styles.filterEmptyText, { color: '#F87171' }]}>
              {error}
            </Text>
          </View>
        ) : bookings.length === 0 ? (
          <EmptyBookings onBook={() => router.push('/(customer)/book')} />
        ) : filtered.length === 0 ? (
          <View style={styles.filterEmpty}>
            <Text style={styles.filterEmptyText}>
              No {filter === 'active' ? 'active' : 'completed'} bookings.
            </Text>
          </View>
        ) : (
          groups.map((g) => (
            <View key={g.key}>
              <View style={styles.monthHeader}>
                <Text style={styles.monthLabel}>{g.label}</Text>
              </View>
              {g.items.map((b) => (
                <BookingRow
                  key={b.id}
                  booking={b}
                  onPress={() =>
                    router.push(`/(customer)/booking/${b.id}` as never)
                  }
                />
              ))}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

function EmptyBookings({ onBook }: { onBook: () => void }) {
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.emptyConcentric}>
        <View style={styles.emptyConcentric1} />
        <View style={styles.emptyConcentric2} />
        <View style={styles.emptyConcentric3}>
          <Ionicons name="calendar-outline" size={20} color={COLORS.accent} />
        </View>
      </View>
      <Text style={styles.emptyTitle}>Nothing booked yet</Text>
      <Text style={styles.emptySub}>
        Schedule a session and we&apos;ll handle the rest.
      </Text>
      <TouchableOpacity
        style={styles.emptyCta}
        onPress={onBook}
        activeOpacity={0.85}
      >
        <Text style={styles.emptyCtaText}>Book a session</Text>
        <Ionicons name="arrow-forward" size={13} color="#1a1408" />
      </TouchableOpacity>
    </View>
  );
}

function BookingRow({
  booking,
  onPress,
}: {
  booking: BookingDocument;
  onPress: () => void;
}) {
  const d = bookingDate(booking);
  const live = isLive(booking);
  const status = statusFor(booking);
  const Icon = SERVICE_ICON[booking.serviceType] ?? 'image-outline';
  const dayNum = d.getDate();
  const dayName = d
    .toLocaleDateString('en-IN', { weekday: 'short' })
    .toUpperCase();

  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.85}
      onPress={onPress}
    >
      {/* date block */}
      <View style={styles.dateBlock}>
        <Text style={[styles.dateNum, live && styles.dateNumLive]}>
          {dayNum}
        </Text>
        <Text style={styles.dateDay}>{dayName}</Text>
      </View>
      <View
        style={[
          styles.rowDivider,
          live && { backgroundColor: COLORS.accent },
        ]}
      />
      <View style={styles.rowBody}>
        <View style={styles.rowTitleRow}>
          <Ionicons
            name={Icon}
            size={12}
            color={COLORS.accent}
          />
          <Text style={styles.rowTitle} numberOfLines={1}>
            {SERVICE_TYPE_LABELS[booking.serviceType]}
          </Text>
        </View>
        <Text style={styles.rowSub} numberOfLines={1}>
          {booking.eventLocation}
        </Text>
      </View>
      <StatusPill tone={status.tone} live={live}>
        {status.label}
      </StatusPill>
    </TouchableOpacity>
  );
}

function StatusPill({
  tone,
  live,
  children,
}: {
  tone: StatusInfo['tone'];
  live: boolean;
  children: React.ReactNode;
}) {
  const palette = {
    green: {
      bg: COLORS.successBg,
      fg: COLORS.success,
      br: 'rgba(62,157,124,0.25)',
    },
    gold: {
      bg: COLORS.accentBg,
      fg: COLORS.accent,
      br: 'rgba(201,168,76,0.25)',
    },
    warn: {
      bg: COLORS.warningBg,
      fg: COLORS.warning,
      br: 'rgba(217,162,74,0.25)',
    },
    red: {
      bg: 'rgba(201,90,79,0.12)',
      fg: '#E07B72',
      br: 'rgba(201,90,79,0.28)',
    },
    dim: {
      bg: COLORS.bgElevated,
      fg: COLORS.textSecondary,
      br: COLORS.border,
    },
  }[tone];
  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: palette.bg, borderColor: palette.br },
      ]}
    >
      {live && <View style={styles.liveDot} />}
      <Text style={[styles.pillText, { color: palette.fg }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBlock: {
    paddingHorizontal: 22,
    paddingBottom: 12,
  },
  eyebrow: {
    fontSize: 10,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
  },
  heading: {
    marginTop: 4,
    fontFamily: FONTS.headingMedium,
    fontSize: 28,
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
  },

  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 22,
    paddingBottom: 14,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
  },
  filterPillActive: {
    backgroundColor: COLORS.accentBg,
    borderColor: 'rgba(201,168,76,0.32)',
  },
  filterPillText: {
    fontSize: 11.5,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 0.3,
    color: COLORS.textSecondary,
  },
  filterPillTextActive: {
    color: COLORS.accent,
  },
  filterEmpty: {
    paddingHorizontal: 22,
    paddingVertical: 28,
    alignItems: 'center',
  },
  filterEmptyText: {
    fontSize: 12.5,
    color: COLORS.textTertiary,
    fontFamily: FONTS.body,
  },

  monthHeader: {
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  monthLabel: {
    fontSize: 11,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.3,
    textTransform: 'uppercase',
    color: COLORS.textTertiary,
  },

  row: {
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  dateBlock: {
    width: 42,
    alignItems: 'center',
    flexShrink: 0,
  },
  dateNum: {
    fontFamily: FONTS.headingMedium,
    fontSize: 22,
    color: COLORS.textPrimary,
    lineHeight: 22,
    letterSpacing: -0.5,
  },
  dateNumLive: {
    color: COLORS.accent,
  },
  dateDay: {
    fontSize: 10,
    color: COLORS.textSecondary,
    marginTop: 3,
    letterSpacing: 0.5,
    fontFamily: FONTS.body,
  },
  rowDivider: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: COLORS.border,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowTitle: {
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  rowSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
    fontFamily: FONTS.body,
  },

  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
    borderWidth: 1,
  },
  pillText: {
    fontSize: 10.5,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 0.3,
  },
  liveDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.success,
  },

  emptyWrap: {
    paddingHorizontal: 30,
    paddingTop: 60,
    alignItems: 'center',
  },
  emptyConcentric: {
    width: 130,
    height: 130,
    marginBottom: 22,
  },
  emptyConcentric1: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyConcentric2: {
    position: 'absolute',
    top: 20,
    left: 20,
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  emptyConcentric3: {
    position: 'absolute',
    top: 40,
    left: 40,
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(201,168,76,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  emptySub: {
    marginTop: 6,
    fontSize: 12.5,
    color: COLORS.textSecondary,
    textAlign: 'center',
    fontFamily: FONTS.body,
  },
  emptyCta: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 11,
  },
  emptyCtaText: {
    color: '#1a1408',
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
  },
});
