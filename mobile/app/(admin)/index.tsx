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
import { COLORS, FONTS, formatDate, formatTime, SERVICE_TYPE_LABELS, WEDDING_EVENT_STATUS_LABELS } from '../../constants';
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
    <SafeAreaView style={styles.container}>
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
          <Text style={styles.greeting}>Good day, {firstName}</Text>
          <Text style={styles.roleLabel}>Studio owner</Text>
          <Text style={styles.dateLine}>{todayStr}</Text>
          {unreadCount > 0 && (
            <TouchableOpacity
              style={styles.unreadHint}
              onPress={() => router.push('/(admin)/notifications')}
              activeOpacity={0.8}
            >
              <Ionicons name="notifications" size={14} color={COLORS.accent} />
              <Text style={styles.unreadText}>
                {unreadCount} unread alert{unreadCount === 1 ? '' : 's'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.quickRow}>
          {QUICK_LINKS.map((link) => (
            <TouchableOpacity
              key={link.href}
              style={styles.quickCard}
              onPress={() => router.push(link.href as any)}
              activeOpacity={0.85}
            >
              <Ionicons name={link.icon} size={20} color={COLORS.accent} />
              <Text style={styles.quickLabel}>{link.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {queryError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>
              Couldn’t load today’s schedule. Pull down to try again.
            </Text>
          </View>
        ) : null}

        <Text style={styles.sectionLabel}>TODAY’S BOOKINGS</Text>
        {loading ? (
          <View style={{ gap: 10, marginBottom: 20 }}>
            {[1, 2].map((k) => (
              <LoadingSkeleton key={k} width="100%" height={88} borderRadius={14} />
            ))}
          </View>
        ) : bookingsError ? null : todayBookings.length === 0 ? (
          <View style={{ marginBottom: 16 }}>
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
              <TouchableOpacity
                key={b.id}
                style={styles.card}
                onPress={() => router.push(`/(admin)/booking/${b.id}`)}
                activeOpacity={0.85}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>
                    {serviceTypeLabel(b.serviceType)}
                  </Text>
                  <StatusBadge status={b.status} size="sm" />
                </View>
                <Text style={styles.cardMeta}>{b.customerName}</Text>
                <Text style={styles.cardMeta}>
                  {d ? formatTime(d) : 'Time not set'} · {b.eventLocation}
                </Text>
              </TouchableOpacity>
            );
          })
        )}

        <Text style={[styles.sectionLabel, { marginTop: 8 }]}>
          TODAY’S WEDDING EVENTS
        </Text>
        {loading ? (
          <View style={{ gap: 10 }}>
            {[1, 2].map((k) => (
              <LoadingSkeleton key={k} width="100%" height={88} borderRadius={14} />
            ))}
          </View>
        ) : eventsError ? null : todayEvents.length === 0 ? (
          <EmptyState
            title="No wedding events today"
            subtitle="Ceremony days on the calendar will appear here"
            icon="heart-outline"
          />
        ) : (
          todayEvents.map((ev) => {
            const d = ev.eventDate?.toDate?.() ?? null;
            const label =
              ev.customLabel ||
              WEDDING_EVENT_LABELS[ev.eventType] ||
              ev.eventType;
            return (
              <TouchableOpacity
                key={`${ev.weddingId}-${ev.id}`}
                style={styles.card}
                onPress={() => router.push(`/(admin)/wedding/${ev.weddingId}`)}
                activeOpacity={0.85}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>{label}</Text>
                  <View style={styles.chip}>
                    <Text style={styles.chipText}>
                      {WEDDING_EVENT_STATUS_LABELS[ev.status] || ev.status}
                    </Text>
                  </View>
                </View>
                <Text style={styles.cardMeta}>
                  {ev.brideName && ev.groomName
                    ? `${ev.brideName} & ${ev.groomName}`
                    : ev.customerName || 'Wedding'}
                </Text>
                <Text style={styles.cardMeta}>
                  {d ? `${formatDate(d)} · ${ev.startTime || formatTime(d)}` : 'Date not set'}
                </Text>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingHorizontal: 16, paddingBottom: 110 },
  header: {
    paddingTop: Platform.OS === 'android' ? 28 : 12,
    paddingBottom: 16,
    paddingHorizontal: 4,
  },
  greeting: {
    fontSize: 28,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
  },
  roleLabel: {
    marginTop: 4,
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
    letterSpacing: 0.4,
  },
  dateLine: {
    marginTop: 6,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  unreadHint: {
    marginTop: 12,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accentBg,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  unreadText: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 24,
  },
  quickCard: {
    width: '47%',
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 14,
    gap: 8,
  },
  quickLabel: {
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  sectionLabel: {
    fontSize: 11,
    letterSpacing: 1.4,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    marginBottom: 10,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 10,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  cardMeta: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  errorBox: {
    backgroundColor: COLORS.errorBg,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 13,
    fontFamily: FONTS.body,
  },
  chip: {
    backgroundColor: COLORS.accentBg,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  chipText: {
    color: COLORS.accent,
    fontSize: 10,
    fontFamily: FONTS.bodyMedium,
    letterSpacing: 0.3,
  },
});
