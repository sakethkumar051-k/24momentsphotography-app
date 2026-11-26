import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, RefreshControl, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, MAX_FONT_SCALE, TYPE, timeAgo } from '../constants';
import { EmptyState, LoadingSkeleton } from './ui';
import { useNotifications } from '../hooks/useNotifications';
import { useAuth } from '../hooks/useAuth';
import { log } from '../lib/log';
import {
  getNotificationVisual,
  hrefForNotification,
} from '../lib/notification-routing';

export interface StoredNotification {
  id: string;
  title: string;
  body: string;
  data?: Record<string, string>;
  receivedAt: string;
  read: boolean;
}

const getNotificationConfig = (type?: string) => getNotificationVisual(type);

interface NotificationItemProps {
  item: StoredNotification;
  onDelete: (id: string) => void;
  onPress: (item: StoredNotification) => void;
  first: boolean;
  last: boolean;
}

const NotificationItem = ({ item, onDelete, onPress, first, last }: NotificationItemProps) => {
  const config = getNotificationConfig(
    typeof item.data?.type === 'string' ? item.data.type : undefined,
  );
  const title = item.title || 'Update';

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${item.read ? '' : 'Unread. '}${title}. ${item.body || ''} ${timeAgo(item.receivedAt)}`}
      style={[styles.item, first && styles.itemFirst, last && styles.itemLast, !first && styles.itemDivider]}
    >
      <View style={styles.iconTile}>
        <Ionicons name={config.icon as never} size={20} color={COLORS.textPrimary} />
      </View>

      <View style={styles.contentContainer}>
        <View style={styles.titleRow}>
          <Text style={[styles.titleText, !item.read && styles.titleUnread]} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {title}
          </Text>
          {!item.read && <View style={styles.unreadDot} accessibilityElementsHidden importantForAccessibility="no" />}
        </View>
        {item.body ? (
          <Text style={styles.bodyText} numberOfLines={3} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {item.body}
          </Text>
        ) : null}
        <Text style={styles.timeText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{timeAgo(item.receivedAt)}</Text>
      </View>

      <TouchableOpacity
        onPress={event => { event.stopPropagation(); onDelete(item.id); }}
        style={styles.dismiss}
        accessibilityRole="button"
        accessibilityLabel={`Dismiss notification: ${item.title}`}
      >
        <Ionicons name="close" size={18} color={COLORS.textTertiary} />
      </TouchableOpacity>
    </TouchableOpacity>
  );
};

export default function NotificationsList() {
  const router = useRouter();
  const { userDoc } = useAuth();
  const { notifications, deleteNotification, markRead, markAllRead, unreadCount, isLoading, isRefetching, error, refetch } = useNotifications();

  const handlePress = async (item: StoredNotification) => {
    if (!item.read) {
      try {
        await markRead.mutateAsync(item.id);
      } catch {
        /* surfacing the read-failure isn't worth blocking nav */
      }
    }

    const data = item.data && typeof item.data === 'object' ? item.data : {};
    try {
      router.push(hrefForNotification(userDoc?.role, data));
    } catch (err) {
      log.warn('notification nav failed', err);
    }
  };

  const grouped = React.useMemo(() => {
    const buckets: Record<string, StoredNotification[]> = {
      Work: [],
      Cash: [],
      Wedding: [],
      Album: [],
      Bookings: [],
      Messages: [],
      Other: [],
    };
    for (const n of notifications) {
      const type = typeof n.data?.type === 'string' ? n.data.type : '';
      if (/^(work_assigned|work_status|event_assigned|job_assigned|certificate_ready)$/.test(type) || (!!n.data?.assignmentId && !/message/.test(type))) {
        buckets.Work.push(n);
      } else if (
        /payment|quotation|installment|advance|discount|cash/i.test(type)
      ) {
        buckets.Cash.push(n);
      } else if (/album|photos_ready|disk/i.test(type)) {
        buckets.Album.push(n);
      } else if (/studio_message|customer_message|change_request/i.test(type)) {
        buckets.Messages.push(n);
      } else if (/wedding|event_progress/i.test(type)) {
        buckets.Wedding.push(n);
      } else if (/booking|session|job/i.test(type)) {
        buckets.Bookings.push(n);
      } else {
        buckets.Other.push(n);
      }
    }
    return Object.entries(buckets)
      .filter(([, data]) => data.length > 0)
      .map(([title, data]) => ({ title, data }));
  }, [notifications]);

  type ListRow =
    | { kind: 'header'; id: string; title: string }
    | { kind: 'item'; id: string; item: StoredNotification; first: boolean; last: boolean };

  const flatRows: ListRow[] = grouped.flatMap((s) => [
    { kind: 'header', id: `h-${s.title}`, title: s.title },
    ...s.data.map((item, index) => ({
      kind: 'item' as const,
      id: item.id,
      item,
      first: index === 0,
      last: index === s.data.length - 1,
    })),
  ]);

  const ListHeader = () => {
    return (
      <View>
      {error ? (
        <View style={styles.errorBanner}>
          <Ionicons name="cloud-offline-outline" size={16} color={COLORS.error} />
          <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Couldn’t refresh alerts. Pull down to try again.</Text>
        </View>
      ) : null}
      {unreadCount > 0 ? (
      <View style={styles.listHeaderRow}>
        <Text style={styles.listHeaderLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {unreadCount} unread
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Mark all notifications read"
          disabled={markAllRead.isPending}
          onPress={() => markAllRead.mutate(undefined, { onError: () => Alert.alert('Could not mark alerts read', 'Please try again.') })}
          activeOpacity={0.7}
          style={styles.markAll}
        >
          <Text style={styles.markAllText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Mark all read</Text>
        </TouchableOpacity>
      </View>
      ) : null}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={flatRows}
        keyExtractor={(row) => row.id}
        renderItem={({ item: row, index }) =>
          row.kind === 'header' ? (
            <Text
              style={[styles.sectionTitle, index === 0 && { marginTop: 4 }]}
              accessibilityRole="header"
              maxFontSizeMultiplier={MAX_FONT_SCALE}
            >
              {row.title}
            </Text>
          ) : (
            <NotificationItem
              item={row.item}
              first={row.first}
              last={row.last}
              onDelete={(id) => deleteNotification.mutate(id, { onError: () => Alert.alert('Could not dismiss alert', 'Please try again.') })}
              onPress={handlePress}
            />
          )
        }
        ListHeaderComponent={ListHeader}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: 120 },
          notifications.length === 0 && { flex: 1 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={COLORS.accent} />}
        ListEmptyComponent={
          isLoading ? <LoadingSkeleton width="100%" height={120} borderRadius={20} /> : error ? (
            <EmptyState icon="alert-circle-outline" title="Couldn’t load alerts" subtitle="Try again to load messages and studio updates." actionLabel="Try again" onAction={() => void refetch()} />
          ) : (
            <View style={styles.emptyContainer}>
              <EmptyState
                icon="notifications-outline"
                title="All quiet for now"
                subtitle="Messages, payments, bookings, and shoot updates all land here."
              />
            </View>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  listContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 100 },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: COLORS.errorBg,
    marginBottom: 12,
  },
  errorText: { flex: 1, fontFamily: FONTS.bodyMedium, fontSize: TYPE.bodySm, color: COLORS.textPrimary },
  listHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  listHeaderLabel: { fontSize: TYPE.body, fontFamily: FONTS.bodyMedium, color: COLORS.textSecondary },
  markAll: { minHeight: 48, justifyContent: 'center', paddingLeft: 12 },
  markAllText: { fontSize: 14.5, fontFamily: FONTS.bodySemiBold, color: COLORS.accent },
  sectionTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    letterSpacing: -0.2,
    color: COLORS.textPrimary,
    marginBottom: 10,
    marginTop: 24,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    minHeight: 72,
    paddingLeft: 16,
    paddingRight: 4,
    paddingVertical: 14,
    backgroundColor: COLORS.bgCard,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  itemFirst: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  itemLast: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  itemDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.border },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentContainer: { flex: 1, paddingTop: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleText: { flexShrink: 1, fontFamily: FONTS.bodyMedium, fontSize: 16, lineHeight: 22, color: COLORS.textPrimary },
  titleUnread: { fontFamily: FONTS.bodySemiBold },
  bodyText: { marginTop: 2, fontFamily: FONTS.body, fontSize: TYPE.bodySm, color: COLORS.textSecondary, lineHeight: 20 },
  timeText: { marginTop: 6, fontFamily: FONTS.body, fontSize: TYPE.caption, color: COLORS.textTertiary },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.accent },
  dismiss: { width: 48, height: 48, marginTop: -6, alignItems: 'center', justifyContent: 'center' },
  emptyContainer: { flex: 1, justifyContent: 'center' },
});
