import { serviceTypeLabel } from '../../lib/serviceTypeLabel';
import React, { useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  collection,
  query,
  where,
  getDocs,
  limit,
} from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';

import { db } from '../../lib/firebase';
import { EmptyState, LoadingSkeleton, StatusBadge } from '../../components/ui';
import { COLORS, FONTS, formatDate, SERVICE_TYPE_LABELS } from '../../constants';
import type {
  BookingDocument,
  WorkAssignmentDocument,
  WorkAssignmentStatus,
} from '../../types';
import { log } from '@/lib/log';

const ACTIVE_STATUSES: WorkAssignmentStatus[] = [
  'pending',
  'in_progress',
  'blocked',
];

const STATUS_COLOR: Record<WorkAssignmentStatus, string> = {
  pending: '#8A8A9A',
  in_progress: '#F59E0B',
  done: '#10B981',
  blocked: '#EF4444',
};

async function fetchAssignments(): Promise<WorkAssignmentDocument[]> {
  // Ordering in Firestore excludes legacy assignments without a workDate.
  const snap = await getDocs(query(collection(db, 'workAssignments'), where('status', 'in', ACTIVE_STATUSES), limit(200)));
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as WorkAssignmentDocument))
    .sort((a, b) => (b.workDate?.toDate?.()?.getTime() ?? 0) - (a.workDate?.toDate?.()?.getTime() ?? 0));
}

type LiveRow =
  | { kind: 'assignment'; data: WorkAssignmentDocument }
  | { kind: 'booking'; data: BookingDocument };

export default function AdminLiveScreen() {
  const router = useRouter();

  const {
    data: assignments = [],
    isLoading: loadingA,
    isRefetching: refetchingA,
    refetch: refetchA,
    error: assignmentsError,
  } = useQuery({
    queryKey: ['admin-live-assignments'],
    queryFn: fetchAssignments,
  });

  const {
    data: liveBookings = [],
    isLoading: loadingB,
    isRefetching: refetchingB,
    refetch: refetchB,
    error: bookingsError,
  } = useQuery({
    queryKey: ['admin-live-bookings'],
    queryFn: async () => {
      const snap = await getDocs(
        query(
          collection(db, 'bookings'),
          where('status', '==', 'in_progress'),
          limit(40),
        ),
      );
      return snap.docs.map(
        (d) => ({ id: d.id, ...d.data() } as BookingDocument),
      );
    },
  });

  const rows: LiveRow[] = [
    ...assignments.map((a) => ({ kind: 'assignment' as const, data: a })),
    ...liveBookings.map((b) => ({ kind: 'booking' as const, data: b })),
  ];

  const onRefresh = useCallback(() => {
    refetchA();
    refetchB();
  }, [refetchA, refetchB]);

  const loading = loadingA || loadingB;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Live</Text>
        <Text style={styles.headerSubtitle}>Who’s working on what</Text>
      </View>

      {assignmentsError || bookingsError ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>Couldn’t load all live work. Pull down to try again.</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          {[1, 2, 3, 4].map((k) => (
            <LoadingSkeleton key={k} width="100%" height={100} borderRadius={14} />
          ))}
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) =>
            item.kind === 'assignment'
              ? `a-${item.data.id}`
              : `b-${item.data.id}`
          }
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refetchingA || refetchingB}
              onRefresh={onRefresh}
              tintColor={COLORS.accent}
            />
          }
          ListEmptyComponent={
            <View style={{ marginTop: 40 }}>
              <EmptyState
                title={assignmentsError || bookingsError ? "Live work unavailable" : "Nothing live right now"}
                subtitle="Active assignments and in-progress bookings will appear here"
                actionLabel={assignmentsError || bookingsError ? "Try again" : undefined}
                onAction={onRefresh}
                icon="radio-outline"
              />
            </View>
          }
          renderItem={({ item }) => {
            if (item.kind === 'booking') {
              const b = item.data;
              return (
                <TouchableOpacity
                  style={styles.card}
                  onPress={() => router.push(`/(admin)/booking/${b.id}`)}
                  activeOpacity={0.85}
                >
                  <View style={styles.cardTop}>
                    <Text style={styles.name}>
                      {b.assignedPhotographerName || 'Unassigned'}
                    </Text>
                    <StatusBadge status="in_progress" size="sm" />
                  </View>
                  <Text style={styles.role}>Photographer · booking</Text>
                  <Text style={styles.title}>
                    {serviceTypeLabel(b.serviceType)} ·{' '}
                    {b.customerName}
                  </Text>
                  <Text style={styles.parent}>{b.eventLocation}</Text>
                </TouchableOpacity>
              );
            }

            const a = item.data;
            const workDate = a.workDate?.toDate?.();
            return (
              <TouchableOpacity
                style={styles.card}
                onPress={() => {
                  if (a.parentType === 'booking' && a.bookingId) {
                    router.push(`/(admin)/booking/${a.bookingId}`);
                  } else if (a.weddingId) {
                    router.push(`/(admin)/wedding/${a.weddingId}`);
                  }
                }}
                activeOpacity={0.85}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.name}>{a.assigneeName}</Text>
                  <View
                    style={[
                      styles.statusChip,
                      { borderColor: STATUS_COLOR[a.status] },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusChipText,
                        { color: STATUS_COLOR[a.status] },
                      ]}
                    >
                      {a.status.replace('_', ' ')}
                    </Text>
                  </View>
                </View>
                <Text style={styles.role}>
                  {a.assigneeRole.replace('_', ' ')}
                  {workDate ? ` · ${formatDate(workDate)}` : ''}
                </Text>
                <Text style={styles.title}>{a.title}</Text>
                <Text style={styles.parent}>{a.parentLabel}</Text>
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
    paddingBottom: 16,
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
    marginBottom: 4,
  },
  name: {
    flex: 1,
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  role: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
    textTransform: 'capitalize',
    marginBottom: 6,
  },
  title: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  parent: {
    marginTop: 4,
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  statusChip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusChipText: {
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    textTransform: 'capitalize',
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
});
