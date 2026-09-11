import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, timeAgo } from '../constants';
import { Card } from './ui';
import { useNotifications } from '../hooks/useNotifications';
import { useAuth } from '../hooks/useAuth';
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
          <Text style={styles.titleText} numberOfLines={1}>
            {item.title || 'Update'}
          </Text>
          <Text style={styles.bodyText} numberOfLines={2}>
            {item.body || ''}
          </Text>
          <Text style={styles.timeText}>{timeAgo(item.receivedAt)}</Text>
        </View>

        <View style={styles.rightContainer}>
          {!item.read && <View style={styles.unreadDot} />}
          <TouchableOpacity
            onPress={() => onDelete(item.id)}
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
  const { notifications, deleteNotification, markRead, markAllRead, unreadCount } = useNotifications();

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
      console.warn('notification nav failed', err);
    }
  };

  const ListHeader = () => {
    if (unreadCount === 0) return null;
    return (
      <View style={styles.listHeaderRow}>
        <Text style={styles.listHeaderLabel}>Recent</Text>
        <TouchableOpacity onPress={() => markAllRead.mutate()} activeOpacity={0.7}>
          <Text style={styles.markAllText}>Mark all read</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={notifications}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <NotificationItem
              item={item}
              onDelete={(id) => deleteNotification.mutate(id)}
              onPress={handlePress}
            />
          </View>
        )}
        ListHeaderComponent={ListHeader}
        contentContainerStyle={[styles.listContent, notifications.length === 0 && { flex: 1 }]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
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
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  listContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 100 },
  listHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingHorizontal: 4 },
  listHeaderLabel: { fontSize: 14, fontFamily: FONTS.headingMedium, color: COLORS.textPrimary },
  markAllText: { fontSize: 13, fontFamily: FONTS.bodyMedium, color: COLORS.accent },
  row: { marginBottom: 8 },
  card: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 16, backgroundColor: '#12121A', borderWidth: 1, borderColor: '#2A2A3A' },
  iconCircle: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginRight: 14 },
  contentContainer: { flex: 1, justifyContent: 'center' },
  titleText: { fontFamily: FONTS.headingMedium, fontSize: 15, color: '#FFFFFF', marginBottom: 2 },
  bodyText: { fontFamily: FONTS.body, fontSize: 14, color: '#8A8A9A', lineHeight: 20, marginBottom: 6 },
  timeText: { fontFamily: FONTS.body, fontSize: 12, color: '#4A4A5A' },
  rightContainer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 12 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.accent },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32, marginTop: '40%' },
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
