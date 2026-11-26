import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, RefreshControl, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, TYPE, timeAgo } from '../constants';
import { Card, EmptyState, LoadingSkeleton } from './ui';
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
}

const NotificationItem = ({ item, onDelete, onPress }: NotificationItemProps) => {
  const config = getNotificationConfig(
    typeof item.data?.type === 'string' ? item.data.type : undefined,
  );

  return (
    <TouchableOpacity activeOpacity={0.7} onPress={() => onPress(item)}>
      <Card style={styles.card}>
        <View style={[styles.iconCircle, { backgroundColor: config.bg }]}>
          <Ionicons name={config.icon as never} size={20} color={config.iconColor} />
        </View>

        <View style={styles.contentContainer}>
          <Text style={styles.titleText}>
            {item.title || 'Update'}
          </Text>
          <Text style={styles.bodyText}>
            {item.body || ''}
          </Text>
          <Text style={styles.timeText}>{timeAgo(item.receivedAt)}</Text>
        </View>

        <View style={styles.rightContainer}>
          {!item.read && <View style={styles.unreadDot} />}
          <TouchableOpacity
            onPress={event => { event.stopPropagation(); onDelete(item.id); }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={`Dismiss notification: ${item.title}`}
          >
            <Ionicons name="close" size={16} color="#4A4A5A" />
          </TouchableOpacity>
        </View>
      </Card>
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
    | { kind: 'item'; id: string; item: StoredNotification };

  const flatRows: ListRow[] = grouped.flatMap((s) => [
    { kind: 'header', id: `h-${s.title}`, title: s.title },
    ...s.data.map((item) => ({ kind: 'item' as const, id: item.id, item })),
  ]);

  const ListHeader = () => {
    return (
      <View>
      {error ? <Text style={{ color: COLORS.error, marginBottom: 12 }}>Couldn’t refresh alerts. Pull down to try again.</Text> : null}
      {unreadCount > 0 ? (
      <View style={styles.listHeaderRow}>
        <Text style={styles.listHeaderLabel}>
          {unreadCount} unread
        </Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Mark all notifications read" disabled={markAllRead.isPending} onPress={() => markAllRead.mutate(undefined, { onError: () => Alert.alert('Could not mark alerts read', 'Please try again.') })} activeOpacity={0.7}>
          <Text style={styles.markAllText}>Mark all read</Text>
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
        renderItem={({ item: row }) =>
          row.kind === 'header' ? (
            <Text style={styles.sectionTitle}>{row.title}</Text>
          ) : (
            <View style={styles.row}>
              <NotificationItem
                item={row.item}
                onDelete={(id) => deleteNotification.mutate(id, { onError: () => Alert.alert('Could not dismiss alert', 'Please try again.') })}
                onPress={handlePress}
              />
            </View>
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
          isLoading ? <LoadingSkeleton width="100%" height={120} borderRadius={14} /> : error ? (
            <EmptyState icon="alert-circle-outline" title="Couldn’t load alerts" subtitle="Try again to load messages and studio updates." actionLabel="Try again" onAction={() => void refetch()} />
          ) : (
          <View style={styles.emptyContainer}>
            {/* Concentric rings + glass-blurred gold center disc */}
            <View style={styles.emptyConcentric}>
              <View style={styles.ring1} />
              <View style={styles.ring2} />
              <View style={styles.ring3}>
                <Ionicons
                  name="notifications-outline"
                  size={22}
                  color={COLORS.accent}
                />
              </View>
            </View>
            <Text style={styles.emptyTitle}>All quiet for now</Text>
            <Text style={styles.emptySubtitle}>
              Messages, payments, bookings, and shoot updates all land here.
            </Text>
          </View>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  listContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 100 },
  listHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingHorizontal: 4 },
  listHeaderLabel: { fontSize: TYPE.body, fontFamily: FONTS.bodySemiBold, color: COLORS.textPrimary },
  markAllText: { fontSize: TYPE.bodySm, fontFamily: FONTS.bodyMedium, color: COLORS.textPrimary },
  sectionTitle: {
    fontSize: TYPE.caption,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
    marginBottom: 8,
    marginTop: 8,
  },
  row: { marginBottom: 8 },
  card: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 16, backgroundColor: COLORS.bgCard, borderWidth: 1, borderColor: COLORS.border },
  iconCircle: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginRight: 14 },
  contentContainer: { flex: 1, justifyContent: 'center' },
  titleText: { fontFamily: FONTS.headingMedium, fontSize: TYPE.bodyLg, color: COLORS.textPrimary, marginBottom: 2 },
  bodyText: { fontFamily: FONTS.body, fontSize: TYPE.bodySm, color: COLORS.textSecondary, lineHeight: 20, marginBottom: 6 },
  timeText: { fontFamily: FONTS.body, fontSize: TYPE.caption, color: COLORS.textTertiary },
  rightContainer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 12 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.accent },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  emptyConcentric: { width: 130, height: 130, marginBottom: 22 },
  ring1: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  ring2: {
    position: 'absolute',
    top: 20,
    left: 20,
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  ring3: {
    position: 'absolute',
    top: 40,
    left: 40,
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(201,168,76,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontFamily: FONTS.headingMedium, fontSize: 18, color: COLORS.textPrimary, marginBottom: 6 },
  emptySubtitle: { fontFamily: FONTS.body, fontSize: 12.5, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 18, maxWidth: 240 },
});
