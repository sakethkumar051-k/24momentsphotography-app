import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, Animated as RNAnimated } from 'react-native';
import { useRouter } from 'expo-router';
import { Swipeable } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, timeAgo } from '../constants';
import { Card } from './ui';
import { useNotifications } from '../hooks/useNotifications';

export interface StoredNotification {
  id: string;
  title: string;
  body: string;
  data?: Record<string, string>;
  receivedAt: string;
  read: boolean;
}

const getNotificationConfig = (type?: string) => {
  switch (type) {
    case 'payment_request':
      return { icon: 'logo-usd', iconColor: '#B8960C', bg: 'rgba(245, 158, 11, 0.15)' };
    case 'payment_confirmed':
      return { icon: 'checkmark', iconColor: '#FFFFFF', bg: '#10B981' };
    case 'photos_ready':
      return { icon: 'camera', iconColor: '#FFFFFF', bg: '#8B5CF6' };
    case 'job_assigned':
      return { icon: 'briefcase', iconColor: '#FFFFFF', bg: '#3B82F6' };
    case 'booking_confirmed':
      return { icon: 'calendar', iconColor: '#FFFFFF', bg: '#6366F1' };
    default:
      return { icon: 'notifications', iconColor: '#FFFFFF', bg: '#1A1A26' };
  }
};

interface NotificationItemProps {
  item: StoredNotification;
  onDelete: (id: string) => void;
  onPress: (item: StoredNotification) => void;
}

const NotificationItem = ({ item, onDelete, onPress }: NotificationItemProps) => {
  const config = getNotificationConfig(item.data?.type);

  const renderRightActions = (progress: RNAnimated.AnimatedInterpolation<number>, dragX: RNAnimated.AnimatedInterpolation<number>) => {
    const scale = dragX.interpolate({
      inputRange: [-80, 0],
      outputRange: [1, 0],
      extrapolate: 'clamp',
    });

    return (
      <TouchableOpacity
        style={styles.deleteAction}
        onPress={() => onDelete(item.id)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`Delete notification: ${item.title}`}
      >
        <RNAnimated.View style={{ transform: [{ scale }] }}>
          <Ionicons name="trash" size={24} color="#FFFFFF" />
        </RNAnimated.View>
      </TouchableOpacity>
    );
  };

  return (
    <Swipeable renderRightActions={renderRightActions} containerStyle={styles.swipeableContainer}>
      <TouchableOpacity activeOpacity={0.7} onPress={() => onPress(item)}>
        <Card style={styles.card}>
          <View style={[styles.iconCircle, { backgroundColor: config.bg }]}>
            <Ionicons name={config.icon as any} size={20} color={config.iconColor} />
          </View>
          
          <View style={styles.contentContainer}>
            <Text style={styles.titleText} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.bodyText} numberOfLines={2}>
              {item.body}
            </Text>
            <Text style={styles.timeText}>
              {timeAgo(item.receivedAt)}
            </Text>
          </View>
          
          <View style={styles.rightContainer}>
            {!item.read && <View style={styles.unreadDot} />}
            <Ionicons name="chevron-forward" size={16} color="#4A4A5A" />
          </View>
        </Card>
      </TouchableOpacity>
    </Swipeable>
  );
};

export default function NotificationsList() {
  const router = useRouter();
  const { notifications, deleteNotification, markRead, markAllRead, unreadCount } = useNotifications();

  const handlePress = async (item: StoredNotification) => {
    if (!item.read) {
      try {
        await markRead.mutateAsync(item.id);
      } catch {
        /* surfacing the read-failure isn't worth blocking nav */
      }
    }

    const type = item.data?.type;
    const bookingId = item.data?.bookingId;

    if (typeof bookingId !== 'string' || bookingId.length === 0) return;

    try {
      if (['payment_request', 'payment_confirmed', 'photos_ready', 'booking_confirmed'].includes(type || '')) {
        router.push(`/(customer)/booking/${bookingId}`);
      } else if (type === 'job_assigned') {
        router.push(`/(photographer)/job/${bookingId}`);
      }
    } catch {
      /* router.push throws if route isn't registered; ignore silently */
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
          <NotificationItem 
            item={item} 
            onDelete={(id) => deleteNotification.mutate(id)} 
            onPress={handlePress} 
          />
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
              We&apos;ll let you know the moment your team&apos;s status changes.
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
  swipeableContainer: { marginBottom: 8, borderRadius: 16 },
  card: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 16, backgroundColor: '#12121A', borderWidth: 1, borderColor: '#2A2A3A' },
  iconCircle: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginRight: 14 },
  contentContainer: { flex: 1, justifyContent: 'center' },
  titleText: { fontFamily: FONTS.headingMedium, fontSize: 15, color: '#FFFFFF', marginBottom: 2 },
  bodyText: { fontFamily: FONTS.body, fontSize: 14, color: '#8A8A9A', lineHeight: 20, marginBottom: 6 },
  timeText: { fontFamily: FONTS.body, fontSize: 12, color: '#4A4A5A' },
  rightContainer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 12 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.accent },
  deleteAction: { backgroundColor: '#EF4444', justifyContent: 'center', alignItems: 'center', width: 80, height: '100%', borderRadius: 16, paddingVertical: 14 },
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
