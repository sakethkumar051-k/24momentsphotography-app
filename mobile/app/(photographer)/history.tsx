import React, { useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../hooks/useAuth';
import { StatusBadge } from '../../components/StatusBadge';
import { SkeletonList } from '../../components/SkeletonCard';
import { COLORS, formatDate } from '../../constants';
import { useScreenLayout } from '../../lib/layout';

import { fetchCrewHistory, type HistoryItem } from '../../lib/crew-history';

export default function HistoryScreen() {
  const { userDoc } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const layout = useScreenLayout();
  const { data: jobs = [], isLoading, isError, refetch, isRefetching } = useQuery<HistoryItem[]>({
    queryKey: ['crew-history', userDoc?.uid, userDoc?.role, userDoc?.capabilities?.join(',')],
    enabled: !!userDoc?.uid,
    queryFn: () => fetchCrewHistory(userDoc!.uid, userDoc!.role, userDoc!.capabilities),
  });
  useFocusEffect(useCallback(() => { if (userDoc?.uid) void refetch(); }, [userDoc?.uid, refetch]));
  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.headerTitle}>History</Text>
        <Text style={styles.headerSubtitle}>{isLoading ? 'Loading your completed work…' : isError ? 'Completed shoots and tasks' : `${jobs.length} completed ${jobs.length === 1 ? 'item' : 'items'}`}</Text>
      </View>
      {isLoading ? <SkeletonList count={3} /> : isError ? <View style={styles.centerContent}>
        <Ionicons name="cloud-offline-outline" size={48} color={COLORS.textSecondary} />
        <Text style={styles.errorTitle}>Could not load history</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => void refetch()}><Text style={styles.retryButtonText}>Try again</Text></TouchableOpacity>
      </View> : <FlatList data={jobs} keyExtractor={item => item.id}
        contentContainerStyle={[styles.listContent, { paddingBottom: layout.tabClear + 24 }, jobs.length === 0 && styles.emptyContainer]}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={COLORS.accent} />}
        renderItem={({ item }) => <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => router.push(item.href as never)} accessibilityRole="button" accessibilityLabel={`Open ${item.title}, ${item.subtitle}`}>
          <View style={styles.cardHeader}><Text style={styles.cardTitle}>{item.title}</Text><StatusBadge status={item.status} /></View>
          <View style={styles.cardDetails}>
            <View style={styles.detailRow}><Ionicons name="person-outline" size={16} color={COLORS.accent} /><Text style={styles.detailText}>{item.subtitle}</Text></View>
            <View style={styles.detailRow}><Ionicons name="calendar-outline" size={16} color={COLORS.accent} /><Text style={styles.detailText}>{item.date ? formatDate(item.date) : 'Date not set'}</Text></View>
            {!!item.location && <View style={styles.detailRow}><Ionicons name="location-outline" size={16} color={COLORS.accent} /><Text style={styles.detailText}>{item.location}</Text></View>}
          </View>
        </TouchableOpacity>}
        ListEmptyComponent={<View style={styles.emptyState}><Ionicons name="time-outline" size={56} color={COLORS.accent} /><Text style={styles.emptyTitle}>No completed jobs yet</Text><Text style={styles.emptySubtitle}>Finished shoots and edits will appear here.</Text></View>}
      />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.primary,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 60,
    paddingBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  headerSubtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flex: 1,
    marginRight: 12,
  },
  cardDetails: {
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    flex: 1,
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 16,
  },
  retryButton: {
    backgroundColor: COLORS.gold,
    borderRadius: 10,
    paddingHorizontal: 28,
    paddingVertical: 12,
    marginTop: 20,
  },
  retryButtonText: {
    color: COLORS.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  emptyState: {
    alignItems: 'center',
    padding: 40,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 8,
    textAlign: 'center',
  },
});
