import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  collection,
  collectionGroup,
  query,
  where,
  getDocs,
  limit,
  Timestamp,
} from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../lib/firebase';
import { ScreenHeader, EmptyState } from '../../components/ui';
import {
  COLORS,
  FONTS,
  MAX_FONT_SCALE,
  RADIUS,
  formatDate,
  formatTime,
  SERVICE_TYPE_LABELS,
} from '../../constants';
import type { BookingDocument, WeddingEventDocument } from '../../types';
import { WEDDING_EVENT_LABELS } from '../../types';
import { log } from '@/lib/log';
import { calendarWindow, eventStartMillis } from '../../lib/workflow';
import { serviceTypeLabel } from '../../lib/serviceTypeLabel';

type DayItem =
  | { kind: 'booking'; data: BookingDocument; at: number }
  | { kind: 'event'; data: WeddingEventDocument; at: number };

function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nextSevenBounds() {
  const { start, end } = calendarWindow(new Date(), 7);
  return {
    start: Timestamp.fromDate(start),
    end: Timestamp.fromDate(end),
  };
}

function dayTitle(d: Date): string {
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  if (dayKey(d) === dayKey(today)) return 'Today';
  if (dayKey(d) === dayKey(tomorrow)) return 'Tomorrow';
  return d.toLocaleDateString('en-IN', { weekday: 'long' });
}

function ScheduleRow({
  time,
  kind,
  title,
  meta,
  onPress,
}: {
  time: string;
  kind: string;
  title: string;
  meta?: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={[time, kind, title, meta].filter(Boolean).join(', ')}
    >
      <View style={styles.timeCol}>
        <Text style={styles.timeText} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{time}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{title}</Text>
        {meta ? (
          <Text style={styles.meta} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{meta}</Text>
        ) : null}
        <View style={styles.kindChip}>
          <Text style={styles.kindText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{kind}</Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
    </TouchableOpacity>
  );
}

export default function AdminScheduleScreen() {
  const router = useRouter();
  const { start, end } = nextSevenBounds();

  const {
    data: items = [],
    isLoading,
    isRefetching,
    refetch,
    error,
  } = useQuery({
    queryKey: ['admin-schedule-7d', start.toMillis()],
    queryFn: async () => {
      let bookings: BookingDocument[] = [];
      let events: WeddingEventDocument[] = [];
      try {
        const bSnap = await getDocs(
          query(
            collection(db, 'bookings'),
            where('eventDate', '>=', start),
            where('eventDate', '<=', end),
            limit(80),
          ),
        );
        bookings = bSnap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as BookingDocument),
        );
      } catch (err) {
        log.warn('schedule bookings', err);
        throw err;
      }
      try {
        const eSnap = await getDocs(
          query(
            collectionGroup(db, 'events'),
            where('eventDate', '>=', start),
            where('eventDate', '<=', end),
            limit(80),
          ),
        );
        events = eSnap.docs.map((d) => {
          const data = d.data() as WeddingEventDocument;
          return {
            ...data,
            id: d.id,
            weddingId: data.weddingId || d.ref.parent.parent?.id || '',
          } as WeddingEventDocument;
        });
      } catch (err) {
        log.warn('schedule events index fallback', err);
        const weddings = await getDocs(query(collection(db, 'weddings'), limit(80)));
        const startMs = start.toMillis();
        const endMs = end.toMillis();
        const nested = await Promise.all(
          weddings.docs.map(async (w) => {
            const snap = await getDocs(collection(db, 'weddings', w.id, 'events'));
            return snap.docs
              .map((d) => {
                const data = d.data() as WeddingEventDocument;
                const t = data.eventDate?.toDate?.()?.getTime() ?? 0;
                if (t < startMs || t > endMs) return null;
                return {
                  ...data,
                  id: d.id,
                  weddingId: data.weddingId || w.id,
                } as WeddingEventDocument;
              })
              .filter((e): e is WeddingEventDocument => e != null);
          }),
        );
        events = nested.flat();
      }

      const rows: DayItem[] = [
        ...bookings.map((b) => ({
          kind: 'booking' as const,
          data: b,
          at: b.eventDate?.toDate?.()?.getTime() ?? 0,
        })),
        ...events.map((e) => ({
          kind: 'event' as const,
          data: e,
          at: eventStartMillis(e.eventDate?.toDate?.(), e.startTime),
        })),
      ];
      rows.sort((a, b) => a.at - b.at);
      return rows;
    },
  });

  const byDay = useMemo(() => {
    const map = new Map<string, DayItem[]>();
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setHours(12, 0, 0, 0);
      d.setDate(d.getDate() + i);
      map.set(dayKey(d), []);
    }
    for (const item of items) {
      const d = new Date(item.at || Date.now());
      const key = dayKey(d);
      map.get(key)?.push(item);
    }
    return Array.from(map.entries());
  }, [items, start.toMillis()]);

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Schedule" onBack={() => router.back()} subtitle="Next 7 days" />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.accent} size="large" />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => refetch()}
              tintColor={COLORS.accent}
            />
          }
        >
          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                Couldn’t load the schedule. Pull down to try again.
              </Text>
            </View>
          ) : null}

          {!error && byDay.map(([key, dayItems]) => {
            const labelDate = new Date(`${key}T12:00:00`);
            return (
              <View key={key} style={styles.dayBlock}>
                <View style={styles.dayHeaderRow}>
                  <Text style={styles.dayHeader} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {dayTitle(labelDate)}
                  </Text>
                  <Text style={styles.dayDate} maxFontSizeMultiplier={MAX_FONT_SCALE}>{formatDate(labelDate)}</Text>
                </View>
                {dayItems.length === 0 ? (
                  <Text style={styles.emptyDay} maxFontSizeMultiplier={MAX_FONT_SCALE}>Nothing scheduled</Text>
                ) : (
                  dayItems.map((item) => {
                    if (item.kind === 'booking') {
                      const b = item.data;
                      const d = b.eventDate?.toDate?.() ?? new Date();
                      return (
                        <ScheduleRow
                          key={`b-${b.id}`}
                          time={formatTime(d)}
                          kind="Booking"
                          title={`${serviceTypeLabel(b.serviceType)} · ${b.customerName}`}
                          meta={b.eventLocation}
                          onPress={() => router.push(`/(admin)/booking/${b.id}`)}
                        />
                      );
                    }
                    const ev = item.data;
                    const d = ev.eventDate?.toDate?.() ?? new Date();
                    const label =
                      ev.customLabel ||
                      WEDDING_EVENT_LABELS[ev.eventType] ||
                      ev.eventType;
                    return (
                      <ScheduleRow
                        key={`e-${ev.weddingId}-${ev.id}`}
                        time={ev.startTime || formatTime(d)}
                        kind="Wedding event"
                        title={label}
                        meta={ev.brideName && ev.groomName ? `${ev.brideName} & ${ev.groomName}` : undefined}
                        onPress={() =>
                          router.push(`/(admin)/wedding/${ev.weddingId}`)
                        }
                      />
                    );
                  })
                )}
              </View>
            );
          })}

          {!error && items.length === 0 ? (
            <EmptyState
              title="Quiet week ahead"
              subtitle="Bookings and wedding events in the next 7 days will show here"
              icon="calendar-outline"
            />
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 20, paddingBottom: 110 },
  dayBlock: { marginBottom: 24 },
  dayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  dayHeader: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  dayDate: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  emptyDay: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 10,
  },
  timeCol: {
    width: 64,
    alignSelf: 'stretch',
    paddingRight: 12,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: COLORS.border,
  },
  timeText: {
    fontSize: 15,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  title: {
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  meta: {
    marginTop: 2,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  kindChip: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.bgElevated,
  },
  kindText: {
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
  },
  errorBox: {
    backgroundColor: COLORS.errorBg,
    borderRadius: RADIUS.md,
    padding: 14,
    marginBottom: 16,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 14,
    fontFamily: FONTS.body,
  },
});
