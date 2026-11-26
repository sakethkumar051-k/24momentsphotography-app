import { serviceTypeLabel } from '../../lib/serviceTypeLabel';
import { eventStartMillis } from '../../lib/workflow';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Platform,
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
import { useAuth } from '../../hooks/useAuth';
import { useNotifications } from '../../hooks/useNotifications';
import {
  LoadingSkeleton,
  EmptyState,
  StatusBadge,
} from '../../components/ui';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, formatDate, formatTime, SERVICE_TYPE_LABELS, WEDDING_EVENT_STATUS_LABELS } from '../../constants';
import type { BookingDocument, WeddingEventDocument } from '../../types';
import { WEDDING_EVENT_LABELS } from '../../types';
import { log } from '@/lib/log';

function todayBounds() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return {
    start: Timestamp.fromDate(start),
    end: Timestamp.fromDate(end),
  };
}

const QUICK_LINKS: Array<{
  label: string;
  href: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { label: 'Live board', href: '/(admin)/live', icon: 'radio-outline' },
  { label: 'Jobs', href: '/(admin)/jobs', icon: 'briefcase-outline' },
  { label: 'Assign work', href: '/(admin)/assign-work', icon: 'create-outline' },
  { label: 'Finance', href: '/(admin)/finance', icon: 'stats-chart-outline' },
  { label: 'Storage', href: '/(admin)/storage', icon: 'hardware-chip-outline' },
];

export default function AdminHomeScreen() {
  const { userDoc } = useAuth();
  const router = useRouter();
  const { unreadCount } = useNotifications();
  const { start, end } = todayBounds();

  const {
    data: todayBookings = [],
    isLoading: loadingBookings,
    isRefetching,
    refetch,
    error: bookingsError,
  } = useQuery({
    queryKey: ['admin-today-bookings', start.toMillis()],
    queryFn: async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'bookings'),
            where('eventDate', '>=', start),
            where('eventDate', '<=', end),
            limit(40),
          ),
        );
        return snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as BookingDocument))
          // Cancelled or declined requests are not part of today's work.
          .filter((b) => !['cancelled', 'declined'].includes(String(b.status)))
          .sort((a, b) => (a.eventDate?.toMillis?.() ?? 0) - (b.eventDate?.toMillis?.() ?? 0));
      } catch (err) {
        log.warn('admin today bookings', err);
        throw err;
      }
    },
  });

  const {
    data: todayEvents = [],
    isLoading: loadingEvents,
    refetch: refetchEvents,
    error: eventsError,
  } = useQuery({
    queryKey: ['admin-today-events', start.toMillis()],
    queryFn: async () => {
      try {
        const snap = await getDocs(
          query(
            collectionGroup(db, 'events'),
            where('eventDate', '>=', start),
            where('eventDate', '<=', end),
            limit(40),
          ),
        );
        return snap.docs.map((d) => {
          const data = d.data() as WeddingEventDocument;
          return {
            ...data,
            id: d.id,
            weddingId: data.weddingId || d.ref.parent.parent?.id || '',
          } as WeddingEventDocument;
        }).sort((a, b) => eventStartMillis(a.eventDate?.toDate?.(), a.startTime) - eventStartMillis(b.eventDate?.toDate?.(), b.startTime));
      } catch (err) {
        log.warn('admin today events', err);
        throw err;
      }
    },
  });

  const loading = loadingBookings || loadingEvents;
  const todayStr = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const firstName = userDoc?.name?.split(' ')[0] || 'there';
  const queryError = bookingsError || eventsError;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              refetch();
              refetchEvents();
            }}
            tintColor={COLORS.accent}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.dateLine} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {todayStr}
            </Text>
            <Text style={styles.greeting} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Good day, {firstName}
            </Text>
            <Text style={styles.roleLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Studio owner
            </Text>
          </View>
          <TouchableOpacity
            style={styles.bellBtn}
            onPress={() => router.push('/(admin)/notifications')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={
              unreadCount > 0
                ? `Alerts, ${unreadCount} unread`
                : 'Alerts'
            }
          >
            <Ionicons name="notifications-outline" size={22} color={COLORS.textPrimary} />
            {unreadCount > 0 ? (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText} maxFontSizeMultiplier={1}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>

        <View style={styles.kpiRow}>
          <Kpi value={loading ? '–' : String(todayBookings.length)} label="Shoots today" />
          <Kpi value={loading ? '–' : String(todayEvents.length)} label="Wedding events" />
          <Kpi
            value={String(unreadCount)}
            label="Unread alerts"
            onPress={() => router.push('/(admin)/notifications')}
          />
        </View>

        <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Shortcuts
        </Text>
        <View style={styles.quickRow}>
          {QUICK_LINKS.map((link) => (
            <TouchableOpacity
              key={link.href}
              style={styles.quickCard}
              onPress={() => router.push(link.href as any)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={link.label}
            >
              <View style={styles.quickIcon}>
                <Ionicons name={link.icon} size={20} color={COLORS.textPrimary} />
              </View>
              <Text style={styles.quickLabel} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {link.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {queryError ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle-outline" size={18} color={COLORS.error} />
            <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Couldn’t load today’s schedule. Pull down to try again.
            </Text>
          </View>
        ) : null}

        <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Today’s bookings
        </Text>
        {loading ? (
          <View style={styles.skeletons}>
            {[1, 2].map((k) => (
              <LoadingSkeleton key={k} width="100%" height={88} borderRadius={RADIUS.lg} />
            ))}
          </View>
        ) : bookingsError ? null : todayBookings.length === 0 ? (
          <View style={styles.emptyCard}>
            <EmptyState
              title="No bookings today"
              subtitle="Confirmed shoots for today will show here"
              icon="calendar-outline"
            />
          </View>
        ) : (
          todayBookings.map((b) => {
            const d = b.eventDate?.toDate?.() ?? null;
            return (
              <JobRow
                key={b.id}
                time={d ? formatTime(d) : 'No time'}
                title={serviceTypeLabel(b.serviceType)}
                subtitle={b.customerName}
                place={b.eventLocation}
                chip={<StatusBadge status={b.status} size="sm" />}
                onPress={() => router.push(`/(admin)/booking/${b.id}`)}
              />
            );
          })
        )}

        <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Today’s wedding events
        </Text>
        {loading ? (
          <View style={styles.skeletons}>
            {[1, 2].map((k) => (
              <LoadingSkeleton key={k} width="100%" height={88} borderRadius={RADIUS.lg} />
            ))}
          </View>
        ) : eventsError ? null : todayEvents.length === 0 ? (
          <View style={styles.emptyCard}>
            <EmptyState
              title="No wedding events today"
              subtitle="Ceremony days on the calendar will appear here"
              icon="heart-outline"
            />
          </View>
        ) : (
          todayEvents.map((ev) => {
            const d = ev.eventDate?.toDate?.() ?? null;
            const label =
              ev.customLabel ||
              WEDDING_EVENT_LABELS[ev.eventType] ||
              ev.eventType;
            return (
              <JobRow
                key={`${ev.weddingId}-${ev.id}`}
                time={d ? ev.startTime || formatTime(d) : 'No time'}
                title={label}
                subtitle={
                  ev.brideName && ev.groomName
                    ? `${ev.brideName} & ${ev.groomName}`
                    : ev.customerName || 'Wedding'
                }
                place={d ? formatDate(d) : 'Date not set'}
                chip={
                  <View style={styles.chip}>
                    <Text style={styles.chipText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {WEDDING_EVENT_STATUS_LABELS[ev.status] || ev.status}
                    </Text>
                  </View>
                }
                onPress={() => router.push(`/(admin)/wedding/${ev.weddingId}`)}
              />
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Kpi({ value, label, onPress }: { value: string; label: string; onPress?: () => void }) {
  const body = (
    <>
      <Text style={styles.kpiValue} maxFontSizeMultiplier={MAX_FONT_SCALE}>{value}</Text>
      <Text style={styles.kpiLabel} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {label}
      </Text>
    </>
  );
  if (onPress) {
    return (
      <TouchableOpacity
        style={styles.kpi}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
      >
        {body}
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.kpi} accessible accessibilityLabel={`${label}: ${value}`}>
      {body}
    </View>
  );
}

function JobRow({
  time,
  title,
  subtitle,
  place,
  chip,
  onPress,
}: {
  time: string;
  title: string;
  subtitle?: string;
  place?: string;
  chip: React.ReactNode;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={[time, title, subtitle, place].filter(Boolean).join(', ')}
    >
      <View style={styles.timeCol}>
        <Text style={styles.timeText} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {time}
        </Text>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.cardMeta} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {subtitle}
          </Text>
        ) : null}
        {place ? (
          <View style={styles.placeRow}>
            <Ionicons name="location-outline" size={14} color={COLORS.textTertiary} />
            <Text style={styles.cardMeta} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {place}
            </Text>
          </View>
        ) : null}
        <View style={styles.cardFooter}>
          {chip}
          <View style={styles.openLink}>
            <Text style={styles.openLinkText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Open</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.accent} />
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingHorizontal: 20, paddingBottom: 120 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingTop: Platform.OS === 'android' ? 20 : 12,
    paddingBottom: 20,
    gap: 12,
  },
  headerText: { flex: 1 },
  dateLine: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  greeting: {
    fontSize: 30,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
  },
  roleLabel: {
    marginTop: 4,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  bellBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: {
    fontSize: 11,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.bg,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 28,
  },
  kpi: {
    flex: 1,
    minHeight: 92,
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    paddingHorizontal: 14,
    justifyContent: 'space-between',
  },
  kpiValue: {
    fontSize: 28,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.5,
  },
  kpiLabel: {
    marginTop: 6,
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 28,
  },
  quickCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 10,
  },
  quickIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: {
    flex: 1,
    fontSize: 15,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  skeletons: { gap: 12, marginBottom: 28 },
  emptyCard: {
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    marginBottom: 28,
  },
  card: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 12,
    gap: 14,
  },
  timeCol: {
    width: 64,
    paddingRight: 12,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: COLORS.border,
  },
  timeText: {
    fontSize: 15,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  cardBody: { flex: 1, minWidth: 0 },
  cardTitle: {
    fontSize: 16.5,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  cardMeta: {
    flexShrink: 1,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    gap: 8,
  },
  openLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  openLinkText: {
    fontSize: 14,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.errorBg,
    borderRadius: RADIUS.md,
    padding: 14,
    marginBottom: 20,
  },
  errorText: {
    flex: 1,
    color: COLORS.error,
    fontSize: 14,
    fontFamily: FONTS.body,
  },
  chip: {
    backgroundColor: COLORS.statusConfirmedBg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  chipText: {
    color: COLORS.statusConfirmed,
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
  },
});
