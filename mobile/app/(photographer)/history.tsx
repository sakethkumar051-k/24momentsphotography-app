import React, { useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../hooks/useAuth';
import { StatusBadge } from '../../components/StatusBadge';
import { SkeletonList } from '../../components/SkeletonCard';
import { COLORS, FONTS, MAX_FONT_SCALE, formatDate } from '../../constants';
import { OutlineButton } from '../../components/ui';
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
        <Text style={styles.headerTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>History</Text>
        <Text style={styles.headerSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{isLoading ? 'Loading your completed work…' : isError ? 'Completed shoots and tasks' : `${jobs.length} completed ${jobs.length === 1 ? 'item' : 'items'}`}</Text>
      </View>
      {isLoading ? <SkeletonList count={3} /> : isError ? (
        <View style={styles.centerContent}>
          <View style={styles.emptyIcon}>
            <Ionicons name="cloud-offline-outline" size={26} color={COLORS.textSecondary} />
          </View>
          <Text style={styles.emptyTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Could not load history</Text>
          <Text style={styles.emptySubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Check your connection and try again.</Text>
          <OutlineButton title="Try again" onPress={() => void refetch()} style={styles.retryButton} />
        </View>
      ) : (
        <FlatList
          data={jobs}
          keyExtractor={item => item.id}
          contentContainerStyle={[styles.listContent, { paddingBottom: layout.tabClear + 24 }, jobs.length === 0 && styles.emptyContainer]}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={COLORS.accent} />}
          renderItem={({ item }) => {
            const meta = [item.date ? formatDate(item.date) : 'Date not set', item.location].filter(Boolean).join(' · ');
            return (
              <TouchableOpacity
                style={styles.card}
                activeOpacity={0.85}
                onPress={() => router.push(item.href as never)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${item.title}, ${item.subtitle}`}
              >
                <View style={styles.iconTile}>
                  <Ionicons
                    name={item.id.startsWith('edit-') ? 'color-wand-outline' : 'camera-outline'}
                    size={20}
                    color={COLORS.textPrimary}
                  />
                </View>
                <View style={styles.cardBody}>
                  <Text style={styles.cardTitle} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.title}</Text>
                  <Text style={styles.cardSubtitle} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{item.subtitle}</Text>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaText} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>{meta}</Text>
                    <StatusBadge status={item.status} />
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} style={styles.chevron} />
              </TouchableOpacity>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}>
                <Ionicons name="time-outline" size={26} color={COLORS.textPrimary} />
              </View>
              <Text style={styles.emptyTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>No completed jobs yet</Text>
              <Text style={styles.emptySubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Finished shoots and edits will appear here.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  headerTitle: {
    fontSize: 30,
    fontFamily: FONTS.heading,
    letterSpacing: -0.6,
    color: COLORS.textPrimary,
  },
  headerSubtitle: {
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    minHeight: 72,
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    padding: 18,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  cardSubtitle: {
    marginTop: 2,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  metaRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  metaText: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
  },
  chevron: {
    alignSelf: 'center',
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButton: {
    marginTop: 20,
    alignSelf: 'stretch',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  emptyState: {
    alignItems: 'center',
    padding: 32,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginTop: 16,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginTop: 6,
    textAlign: 'center',
  },
});
