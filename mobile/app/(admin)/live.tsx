import { serviceTypeLabel } from '../../lib/serviceTypeLabel';
import { liveAssignments } from '../../lib/workflow';
import React, { useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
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
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, formatDate, SERVICE_TYPE_LABELS } from '../../constants';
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

const STATUS_COLOR: Record<WorkAssignmentStatus, { fg: string; bg: string }> = {
  pending: { fg: COLORS.textSecondary, bg: COLORS.bgElevated },
  in_progress: { fg: COLORS.statusPending, bg: COLORS.statusPendingBg },
  done: { fg: COLORS.statusInProgress, bg: COLORS.statusInProgressBg },
  blocked: { fg: COLORS.unpaid, bg: COLORS.unpaidBg },
};

/** "in_progress" -> "In progress" */
function sentence(value: string | undefined | null): string {
  const text = String(value ?? '').replace(/_/g, ' ');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

async function fetchAssignments(): Promise<WorkAssignmentDocument[]> {
  // Ordering in Firestore excludes legacy assignments without a workDate.
  const snap = await getDocs(query(collection(db, 'workAssignments'), where('status', 'in', ACTIVE_STATUSES), limit(200)));
  return liveAssignments(snap.docs.map(d => ({ id: d.id, ...d.data() } as WorkAssignmentDocument)));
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
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Live
        </Text>
        <Text style={styles.headerSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Who’s working on what
        </Text>
      </View>

      {assignmentsError || bookingsError ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Couldn’t load all live work. Pull down to try again.</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={{ paddingHorizontal: 20, gap: 12 }}>
          {[1, 2, 3, 4].map((k) => (
            <LoadingSkeleton key={k} width="100%" height={100} borderRadius={RADIUS.lg} />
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
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`${b.assignedPhotographerName || 'Unassigned'}, ${serviceTypeLabel(b.serviceType)} for ${b.customerName}`}
                >
                  <View style={styles.cardTop}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>
                        {(b.assignedPhotographerName || '?').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.cardHead}>
                      <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                        {b.assignedPhotographerName || 'Unassigned'}
                      </Text>
                      <Text style={styles.role} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                        Photographer · booking
                      </Text>
                    </View>
                    <StatusBadge status="in_progress" size="sm" />
                  </View>
                  <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                    {serviceTypeLabel(b.serviceType)} ·{' '}
                    {b.customerName}
                  </Text>
                  {b.eventLocation ? (
                    <Text style={styles.parent} maxFontSizeMultiplier={MAX_FONT_SCALE}>{b.eventLocation}</Text>
                  ) : null}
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
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`${a.assigneeName}, ${a.title}, ${sentence(a.status)}`}
              >
                <View style={styles.cardTop}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>
                      {(a.assigneeName || '?').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.cardHead}>
                    <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {a.assigneeName}
                    </Text>
                    <Text style={styles.role} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {sentence(a.assigneeRole)}
                      {workDate ? ` · ${formatDate(workDate)}` : ''}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusChip,
                      { backgroundColor: (STATUS_COLOR[a.status] ?? STATUS_COLOR.pending).bg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusChipText,
                        { color: (STATUS_COLOR[a.status] ?? STATUS_COLOR.pending).fg },
                      ]}
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
                    >
                      {sentence(a.status)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>{a.title}</Text>
                {a.parentLabel ? (
                  <Text style={styles.parent} maxFontSizeMultiplier={MAX_FONT_SCALE}>{a.parentLabel}</Text>
                ) : null}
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
  list: { paddingHorizontal: 20, paddingBottom: 120 },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 12,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  cardHead: { flex: 1, minWidth: 0 },
  name: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  role: {
    marginTop: 2,
    fontSize: 13.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  title: {
    fontSize: 15.5,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  parent: {
    marginTop: 4,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  statusChip: {
    borderRadius: RADIUS.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusChipText: {
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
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
});
