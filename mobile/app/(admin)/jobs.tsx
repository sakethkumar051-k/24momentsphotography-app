import { serviceTypeLabel } from '../../lib/serviceTypeLabel';
import { weddingVenue } from '../../lib/workflow';
import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  collection,
  query,
  getDocs,
  orderBy,
  limit,
} from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../lib/firebase';
import { EmptyState, LoadingSkeleton, StatusBadge } from '../../components/ui';
import {
  COLORS,
  FONTS,
  MAX_FONT_SCALE,
  RADIUS,
  formatDate,
  SERVICE_TYPE_LABELS,
  WEDDING_STATUS_COLORS,
  WEDDING_STATUS_LABELS,
} from '../../constants';
import type { BookingDocument, WeddingDocument } from '../../types';
import { log } from '@/lib/log';

type Segment = 'weddings' | 'bookings';

function DateBlock({ date }: { date?: Date | null }) {
  if (!date) {
    return (
      <View style={styles.dateCol}>
        <Text style={styles.dateDay} maxFontSizeMultiplier={MAX_FONT_SCALE}>–</Text>
        <Text style={styles.dateMonth} maxFontSizeMultiplier={MAX_FONT_SCALE}>No date</Text>
      </View>
    );
  }
  return (
    <View style={styles.dateCol}>
      <Text style={styles.dateDay} maxFontSizeMultiplier={MAX_FONT_SCALE}>{date.getDate()}</Text>
      <Text style={styles.dateMonth} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {date.toLocaleDateString('en-IN', { month: 'short' })}
      </Text>
    </View>
  );
}

export default function AdminJobsScreen() {
  const router = useRouter();
  const [segment, setSegment] = useState<Segment>('weddings');
  const [search, setSearch] = useState('');

  const {
    data: weddings = [],
    isLoading: loadingW,
    isRefetching: refetchingW,
    refetch: refetchW,
    error: weddingsError,
  } = useQuery({
    queryKey: ['admin-jobs-weddings'],
    queryFn: async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'weddings'),
            orderBy('updatedAt', 'desc'),
            limit(40),
          ),
        );
        return snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as WeddingDocument),
        );
      } catch (err) {
        log.warn('admin weddings orderBy failed', err);
        const snap = await getDocs(query(collection(db, 'weddings'), limit(40)));
        const docs = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as WeddingDocument),
        );
        docs.sort(
          (a, b) =>
            (b.updatedAt?.toDate?.()?.getTime() ?? 0) -
            (a.updatedAt?.toDate?.()?.getTime() ?? 0),
        );
        return docs;
      }
    },
  });

  const {
    data: bookings = [],
    isLoading: loadingB,
    isRefetching: refetchingB,
    refetch: refetchB,
    error: bookingsError,
  } = useQuery({
    queryKey: ['admin-jobs-bookings'],
    queryFn: async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'bookings'),
            orderBy('updatedAt', 'desc'),
            limit(40),
          ),
        );
        return snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as BookingDocument),
        );
      } catch (err) {
        log.warn('admin bookings orderBy failed', err);
        const snap = await getDocs(query(collection(db, 'bookings'), limit(40)));
        const docs = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as BookingDocument),
        );
        docs.sort(
          (a, b) =>
            (b.updatedAt?.toDate?.()?.getTime() ?? 0) -
            (a.updatedAt?.toDate?.()?.getTime() ?? 0),
        );
        return docs;
      }
    },
  });

  const q = search.trim().toLowerCase();

  const filteredWeddings = useMemo(() => {
    if (!q) return weddings;
    return weddings.filter((w) => {
      const hay = `${w.brideName} ${w.groomName} ${w.customerName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [weddings, q]);

  const filteredBookings = useMemo(() => {
    if (!q) return bookings;
    return bookings.filter((b) => {
      const hay = `${b.customerName} ${b.serviceType} ${b.eventLocation}`.toLowerCase();
      return hay.includes(q);
    });
  }, [bookings, q]);

  const loading = segment === 'weddings' ? loadingW : loadingB;
  const error = segment === 'weddings' ? weddingsError : bookingsError;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Jobs
        </Text>
        <Text style={styles.headerSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Weddings and bookings
        </Text>
      </View>

      <View style={styles.segment} accessibilityRole="tablist">
        {(['weddings', 'bookings'] as Segment[]).map((s) => (
          <TouchableOpacity
            key={s}
            style={[styles.segmentBtn, segment === s && styles.segmentActive]}
            onPress={() => setSegment(s)}
            activeOpacity={0.7}
            accessibilityRole="tab"
            accessibilityState={{ selected: segment === s }}
          >
            <Text
              style={[
                styles.segmentText,
                segment === s && styles.segmentTextActive,
              ]}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
            >
              {s === 'weddings' ? 'Weddings' : 'Bookings'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.searchWrap}>
        <Ionicons name="search" size={18} color={COLORS.textTertiary} />
        <TextInput
        style={styles.search}
        placeholder={
          segment === 'weddings'
            ? 'Search couple or customer…'
            : 'Search customer or service…'
        }
        placeholderTextColor={COLORS.textTertiary}
        value={search}
        onChangeText={setSearch}
        autoCorrect={false}
        clearButtonMode="while-editing"
        accessibilityLabel="Search jobs"
        maxFontSizeMultiplier={MAX_FONT_SCALE}
      />
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Couldn’t load jobs. Pull down to try again.
          </Text>
        </View>
      ) : null}

      {loading ? (
        <View style={{ paddingHorizontal: 20, gap: 12 }}>
          {[1, 2, 3].map((k) => (
            <LoadingSkeleton key={k} width="100%" height={96} borderRadius={RADIUS.lg} />
          ))}
        </View>
      ) : segment === 'weddings' ? (
        <FlatList
          data={filteredWeddings}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refetchingW}
              onRefresh={() => refetchW()}
              tintColor={COLORS.accent}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No weddings"
              subtitle="Recent wedding inquiries will appear here"
              icon="heart-outline"
            />
          }
          renderItem={({ item }) => {
            const d = item.weddingDate?.toDate?.();
            const statusColor = WEDDING_STATUS_COLORS[item.status] || COLORS.textSecondary;
            const venue = weddingVenue(item);
            return (
              <TouchableOpacity
                style={styles.card}
                onPress={() => router.push(`/(admin)/wedding/${item.id}`)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`${item.brideName} and ${item.groomName}, ${d ? formatDate(d) : 'date not set'}, ${WEDDING_STATUS_LABELS[item.status] || item.status}`}
              >
                <DateBlock date={d} />
                <View style={styles.cardBody}>
                  <Text style={styles.cardTitle} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {item.brideName} & {item.groomName}
                  </Text>
                  {item.customerName ? (
                    <Text style={styles.meta} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {item.customerName}
                    </Text>
                  ) : null}
                  {venue ? (
                    <View style={styles.placeRow}>
                      <Ionicons name="location-outline" size={14} color={COLORS.textTertiary} />
                      <Text style={styles.meta} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                        {venue}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.cardFooter}>
                    <View style={[styles.chip, { backgroundColor: `${statusColor}24` }]}>
                      <Text style={[styles.chipText, { color: statusColor }]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                        {WEDDING_STATUS_LABELS[item.status] || item.status}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      ) : (
        <FlatList
          data={filteredBookings}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refetchingB}
              onRefresh={() => refetchB()}
              tintColor={COLORS.accent}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No bookings"
              subtitle="Recent bookings will appear here"
              icon="briefcase-outline"
            />
          }
          renderItem={({ item }) => {
            const d = item.eventDate?.toDate?.();
            return (
              <TouchableOpacity
                style={styles.card}
                onPress={() => router.push(`/(admin)/booking/${item.id}`)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`${serviceTypeLabel(item.serviceType)} for ${item.customerName}, ${d ? formatDate(d) : 'date not set'}`}
              >
                <DateBlock date={d} />
                <View style={styles.cardBody}>
                  <Text style={styles.cardTitle} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {serviceTypeLabel(item.serviceType)}
                  </Text>
                  {item.customerName ? (
                    <Text style={styles.meta} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {item.customerName}
                    </Text>
                  ) : null}
                  {item.eventLocation ? (
                    <View style={styles.placeRow}>
                      <Ionicons name="location-outline" size={14} color={COLORS.textTertiary} />
                      <Text style={styles.meta} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                        {item.eventLocation}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.cardFooter}>
                    <StatusBadge status={item.status} size="sm" />
                    <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
  },
  headerTitle: {
    fontSize: 30,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
  },
  headerSubtitle: {
    marginTop: 4,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  segment: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 12,
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.md,
    padding: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: COLORS.bgElevatedHi,
  },
  segmentText: {
    fontSize: 15,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 16,
    minHeight: 48,
    backgroundColor: COLORS.bgInput,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
  },
  search: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 16,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
  },
  list: { paddingHorizontal: 20, paddingBottom: 120 },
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
  dateCol: {
    width: 52,
    height: 56,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateDay: {
    fontSize: 20,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
  },
  dateMonth: {
    fontSize: 12.5,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
  },
  cardBody: { flex: 1, minWidth: 0 },
  cardTitle: {
    fontSize: 16.5,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  meta: {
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
  errorBox: {
    marginHorizontal: 20,
    marginBottom: 12,
    backgroundColor: COLORS.errorBg,
    borderRadius: RADIUS.md,
    padding: 14,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 14,
    fontFamily: FONTS.body,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
    maxWidth: 180,
  },
  chipText: {
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
  },
});
