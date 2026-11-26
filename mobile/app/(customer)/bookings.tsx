import React, { useState, useMemo, useCallback } from 'react';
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
import { useRouter, useFocusEffect } from 'expo-router';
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
  MAX_FONT_SCALE,
  TAP_MIN,
  TYPE,
  formatPrice,
} from '../../constants';
import type {
  BookingDocument,
  BookingStatus,
  PaymentStatus,
  ServiceType,
} from '../../types';
import { log } from '@/lib/log';
import { useScreenLayout } from '../../lib/layout';
import { serviceTypeLabel } from '../../lib/serviceTypeLabel';
import { bookingPill } from '../../lib/nextStep';
import ProgressBar from '../../components/ui/ProgressBar';
import EmptyState from '../../components/ui/EmptyState';

/** Where a booking is in its journey, for the thin progress bar on each card. */
const JOURNEY: Partial<Record<BookingStatus, { step: number; label: string }>> = {
  pending: { step: 1, label: 'Request sent' },
  confirmed: { step: 2, label: 'Confirmed' },
  in_progress: { step: 3, label: 'Shoot day' },
  completed: { step: 4, label: 'Editing' },
  delivered: { step: 5, label: 'Photos ready' },
};
const JOURNEY_STEPS = 5;

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'leads', label: 'Enquiries' },
  { key: 'active', label: 'Confirmed' },
  { key: 'completed', label: 'Completed' },
  { key: 'closed', label: 'Closed' },
] as const;

const SERVICE_ICON: Record<ServiceType, keyof typeof Ionicons.glyphMap> = {
  birthday_pre_shoot: 'gift-outline',
  birthday_shoot: 'balloon-outline',
  cradle_shoot: 'happy-outline',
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
  // Same wording as the booking's own next step (cancelled/declined first).
  return bookingPill(b, formatPrice);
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
  const layout = useScreenLayout();
  const { user } = useAuth();

  const [bookings, setBookings] = useState<BookingDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'leads' | 'active' | 'completed' | 'closed'>('all');

  const fetchBookings = useCallback(async () => {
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
  }, [user?.uid]);

  useFocusEffect(useCallback(() => {
    void fetchBookings();
  }, [fetchBookings]));

  const filtered = useMemo(() => {
    if (filter === 'all') return bookings;
    if (filter === 'leads') return bookings.filter(b => b.status === 'pending');
    if (filter === 'active') {
      return bookings.filter(b => b.status === 'confirmed' || b.status === 'in_progress');
    }
    if (filter === 'closed') {
      return bookings.filter(b => b.status === 'cancelled' || b.status === 'declined');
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
          paddingBottom: layout.tabClear + 24,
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
          <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Bookings
          </Text>
          <Text style={styles.headerSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Your shoots and what happens next. Weddings live on the Weddings tab.
          </Text>
        </View>

        {/* Filter pills */}
        {bookings.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {FILTERS.map(({ key, label }) => {
              const active = filter === key;
              return (
                <TouchableOpacity
                  key={key}
                  onPress={() => setFilter(key)}
                  accessibilityRole="button"
                  accessibilityLabel={`Show ${label.toLowerCase()} bookings`}
                  accessibilityState={{ selected: active }}
                  activeOpacity={0.85}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text
                    style={[styles.filterPillText, active && styles.filterPillTextActive]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="cloud-offline-outline" size={20} color={COLORS.error} />
            <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {error}
            </Text>
          </View>
        ) : bookings.length === 0 ? (
          <EmptyBookings onBook={() => router.push('/(customer)/book')} />
        ) : filtered.length === 0 ? (
          <View style={styles.filterEmpty}>
            <Text style={styles.filterEmptyText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              No {filter === 'leads' ? 'enquiries' : filter === 'active' ? 'confirmed bookings' : filter === 'completed' ? 'completed bookings' : 'cancelled or declined bookings'}.
            </Text>
          </View>
        ) : (
          groups.map((g) => (
            <View key={g.key}>
              <View style={styles.monthHeader}>
                <Text style={styles.monthLabel} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {g.label}
                </Text>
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
    <EmptyState
      icon="calendar-outline"
      title="Nothing booked yet"
      subtitle="Schedule a session and we'll handle the rest."
      actionLabel="Book a session"
      onAction={onBook}
    />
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
  const title = serviceTypeLabel(booking.serviceType);
  const dateLabel = d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const place = booking.eventLocation || 'Location to be confirmed';
  const journey = JOURNEY[booking.status];

  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${dateLabel}, ${place}. ${status.label}`}
      accessibilityHint="Opens booking details"
    >
      <View style={styles.rowTop}>
        <View style={[styles.iconTile, live && styles.iconTileLive]}>
          <Ionicons
            name={Icon}
            size={20}
            color={live ? COLORS.accent : COLORS.textPrimary}
          />
        </View>
        <View style={styles.rowBody}>
          <Text style={styles.rowTitle} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {title}
          </Text>
          <Text style={styles.rowSub} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {dateLabel} · {place}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
      </View>

      <View style={styles.rowMeta}>
        <StatusPill tone={status.tone} live={live}>{status.label}</StatusPill>
      </View>

      {journey && (
        <ProgressBar
          step={journey.step}
          total={JOURNEY_STEPS}
          label={journey.label}
          style={styles.rowProgress}
        />
      )}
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
    green: { bg: 'rgba(62,157,124,0.16)', fg: COLORS.success },
    gold: { bg: COLORS.accentBg, fg: COLORS.accent },
    warn: { bg: 'rgba(217,162,74,0.16)', fg: COLORS.warning },
    red: { bg: 'rgba(201,90,79,0.16)', fg: '#E07B72' },
    dim: { bg: COLORS.bgElevated, fg: COLORS.textSecondary },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      {live && <View style={styles.liveDot} />}
      <Text
        style={[styles.pillText, { color: palette.fg }]}
        numberOfLines={1}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
      >
        {children}
      </Text>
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
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  heading: {
    fontFamily: FONTS.heading,
    fontSize: TYPE.hero,
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
  },
  headerSub: {
    marginTop: 6,
    fontSize: TYPE.body,
    lineHeight: 22,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    maxWidth: 340,
  },

  filterRow: {
    paddingHorizontal: 20,
    paddingBottom: 8,
    gap: 8,
  },
  filterPill: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: COLORS.bgElevated,
    justifyContent: 'center',
  },
  filterPillActive: {
    backgroundColor: COLORS.textPrimary,
  },
  filterPillText: {
    fontSize: 14.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
  },
  filterPillTextActive: {
    color: COLORS.bg,
  },
  filterEmpty: {
    paddingHorizontal: 20,
    paddingVertical: 40,
    alignItems: 'center',
  },
  filterEmptyText: {
    fontSize: TYPE.body,
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
    textAlign: 'center',
  },
  errorBox: {
    marginHorizontal: 20,
    marginTop: 16,
    padding: 16,
    borderRadius: 14,
    backgroundColor: COLORS.errorBg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  errorText: {
    flex: 1,
    fontSize: TYPE.body,
    lineHeight: 22,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
  },

  monthHeader: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 10,
  },
  monthLabel: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },

  row: {
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 18,
    minHeight: TAP_MIN + 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTileLive: {
    backgroundColor: COLORS.accentBg,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontSize: 16.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  rowSub: {
    fontSize: TYPE.bodySm,
    color: COLORS.textSecondary,
    marginTop: 3,
    lineHeight: 20,
    fontFamily: FONTS.body,
  },
  rowMeta: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowProgress: {
    marginTop: 14,
  },

  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  pillText: {
    fontSize: TYPE.caption,
    fontFamily: FONTS.bodySemiBold,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.success,
  },
});
