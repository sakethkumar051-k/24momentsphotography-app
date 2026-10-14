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
  Platform,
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

import { db } from '../../lib/firebase';
import { EmptyState, LoadingSkeleton, StatusBadge } from '../../components/ui';
import {
  COLORS,
  FONTS,
  formatDate,
  SERVICE_TYPE_LABELS,
  WEDDING_STATUS_LABELS,
} from '../../constants';
import type { BookingDocument, WeddingDocument } from '../../types';
import { log } from '@/lib/log';

type Segment = 'weddings' | 'bookings';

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
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Jobs</Text>
        <Text style={styles.headerSubtitle}>Weddings & bookings</Text>
      </View>

      <View style={styles.segment}>
        {(['weddings', 'bookings'] as Segment[]).map((s) => (
          <TouchableOpacity
            key={s}
            style={[styles.segmentBtn, segment === s && styles.segmentActive]}
            onPress={() => setSegment(s)}
            activeOpacity={0.85}
          >
            <Text
              style={[
                styles.segmentText,
                segment === s && styles.segmentTextActive,
              ]}
            >
              {s === 'weddings' ? 'Weddings' : 'Bookings'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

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
      />

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>
            Couldn’t load jobs. Pull down to try again.
          </Text>
        </View>
      ) : null}

      {loading ? (
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          {[1, 2, 3].map((k) => (
            <LoadingSkeleton key={k} width="100%" height={90} borderRadius={14} />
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
            return (
              <TouchableOpacity
                style={styles.card}
                onPress={() => router.push(`/(admin)/wedding/${item.id}`)}
                activeOpacity={0.85}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>
                    {item.brideName} & {item.groomName}
                  </Text>
                  <View style={styles.chip}>
                    <Text style={styles.chipText}>
                      {WEDDING_STATUS_LABELS[item.status] || item.status}
                    </Text>
                  </View>
                </View>
                <Text style={styles.meta}>{item.customerName}</Text>
                <Text style={styles.meta}>
                  {d ? formatDate(d) : 'Date not set'} · {weddingVenue(item)}
                </Text>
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
                activeOpacity={0.85}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>
                    {serviceTypeLabel(item.serviceType)}
                  </Text>
                  <StatusBadge status={item.status} size="sm" />
                </View>
                <Text style={styles.meta}>{item.customerName}</Text>
                <Text style={styles.meta}>
                  {d ? formatDate(d) : '—'} · {item.eventLocation}
                </Text>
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
    paddingTop: Platform.OS === 'android' ? 40 : 20,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
  },
  headerSubtitle: {
    marginTop: 4,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  segment: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: COLORS.accentBg,
  },
  segmentText: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: COLORS.accent,
  },
  search: {
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.inputBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
  },
  list: { paddingHorizontal: 16, paddingBottom: 110 },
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
    gap: 8,
    marginBottom: 6,
  },
  cardTitle: {
    flex: 1,
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  meta: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  errorBox: {
    marginHorizontal: 16,
    marginBottom: 10,
    backgroundColor: COLORS.errorBg,
    borderRadius: 12,
    padding: 12,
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
    maxWidth: 120,
  },
  chipText: {
    color: COLORS.accent,
    fontSize: 10,
    fontFamily: FONTS.bodyMedium,
  },
});
