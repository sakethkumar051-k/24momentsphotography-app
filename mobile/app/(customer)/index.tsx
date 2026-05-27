import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

import { useAuth } from '../../hooks/useAuth';
import { useNotifications } from '../../hooks/useNotifications';
import { COLORS, FONTS } from '../../constants';
import type { ServiceType } from '../../types';

const SERVICE_TYPES: ServiceType[] = [
  'portrait',
  'event',
  'corporate',
  'maternity',
  'newborn',
  'other',
];

const SERVICE_LABEL: Record<ServiceType, string> = {
  wedding: 'Wedding',
  portrait: 'Portrait',
  event: 'Event',
  corporate: 'Corporate',
  maternity: 'Maternity',
  newborn: 'Newborn',
  other: 'Custom',
};

const SERVICE_PRICE: Record<ServiceType, string> = {
  wedding: 'From ₹1.5L',
  portrait: 'From ₹8K',
  event: 'From ₹15K',
  corporate: 'From ₹12K',
  maternity: 'From ₹10K',
  newborn: 'From ₹10K',
  other: 'Custom',
};

const SERVICE_ION: Record<ServiceType, keyof typeof Ionicons.glyphMap> = {
  wedding: 'heart-outline',
  portrait: 'camera-outline',
  event: 'sparkles-outline',
  corporate: 'briefcase-outline',
  maternity: 'flower-outline',
  newborn: 'happy-outline',
  other: 'image-outline',
};

function todayLabel(now = new Date()): string {
  return now
    .toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
    .replace(',', '');
}

export default function CustomerHomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userDoc } = useAuth();
  const { unreadCount } = useNotifications();

  const [refreshing, setRefreshing] = useState(false);

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle="light-content"
        backgroundColor="transparent"
        translucent
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: 140,
          paddingTop: Math.max(insets.top + 6, 48),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              try {
                Haptics.selectionAsync();
              } catch {
                /* noop */
              }
              setTimeout(() => setRefreshing(false), 600);
            }}
            tintColor={COLORS.accent}
          />
        }
      >
        {/* Top — minimal: date stamp + bell, no logo (UX principle) */}
        <View style={styles.topRow}>
          <Text style={styles.dateStamp}>{todayLabel()}</Text>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => router.push('/(customer)/notifications')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={
              unreadCount > 0
                ? `Notifications, ${unreadCount} unread`
                : 'Notifications'
            }
          >
            <View>
              <Ionicons
                name="notifications-outline"
                size={18}
                color={COLORS.textSecondary}
              />
              {unreadCount > 0 && <View style={styles.bellDot} />}
            </View>
          </TouchableOpacity>
        </View>

        {/* Editorial serif headline */}
        <View style={styles.welcomeBlock}>
          <Text style={styles.eyebrow}>Welcome back</Text>
          <Text style={styles.serifHero}>
            Every <Text style={styles.serifAccent}>moment</Text>,{'\n'}
            archive-quality.
          </Text>
          <Text style={styles.lede}>
            Your wedding crew, your single-session bookings, and every
            milestone in between — all here.
          </Text>
        </View>

        {/* Wedding hero card with image-ratio top + 2-up stat foot */}
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={() => {
            try {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
                () => {},
              );
            } catch {
              /* noop */
            }
            router.push('/(customer)/weddings');
          }}
          style={styles.weddingCard}
        >
          <View style={styles.weddingHero}>
            <View style={styles.livePillRow}>
              <View style={styles.livePill}>
                <View style={styles.liveDot} />
                <Text style={styles.livePillText}>Live</Text>
              </View>
            </View>
            <View>
              <Text style={styles.weddingCouple}>
                {userDoc?.name?.split(' ')[0] ?? 'Your'}{' '}
                <Text style={styles.weddingAmp}>&</Text> partner
              </Text>
              <Text style={styles.weddingMeta}>
                Open dashboard · 9 events
              </Text>
            </View>
          </View>
          <View style={styles.weddingStatsRow}>
            <View style={styles.weddingStatGroup}>
              <Stat n="58%" l="Paid" />
              <View style={styles.statDivider} />
              <Stat n="3/9" l="Events" />
            </View>
            <Ionicons
              name="arrow-forward"
              size={14}
              color={COLORS.accent}
            />
          </View>
        </TouchableOpacity>

        {/* Single-session grid */}
        <View style={styles.sessionsBlock}>
          <Text style={styles.eyebrowDim}>Book a session</Text>
          <View style={styles.sessionsGrid}>
            {SERVICE_TYPES.map((t) => (
              <CompactSession
                key={t}
                icon={SERVICE_ION[t]}
                label={SERVICE_LABEL[t]}
                sub={SERVICE_PRICE[t]}
                onPress={() =>
                  router.push({
                    pathname: '/(customer)/book',
                    params: { serviceType: t },
                  })
                }
              />
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function Stat({ n, l }: { n: string; l: string }) {
  return (
    <View>
      <Text style={styles.statN}>{n}</Text>
      <Text style={styles.statL}>{l}</Text>
    </View>
  );
}

function CompactSession({
  icon,
  label,
  sub,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={() => {
        try {
          Haptics.selectionAsync();
        } catch {
          /* noop */
        }
        onPress();
      }}
      style={styles.compactCard}
    >
      <Ionicons name={icon} size={16} color={COLORS.accent} />
      <Text style={styles.compactLabel}>{label}</Text>
      <Text style={styles.compactSub}>{sub}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },

  topRow: {
    paddingHorizontal: 22,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dateStamp: {
    fontSize: 11,
    color: COLORS.textSecondary,
    letterSpacing: 0.4,
    fontFamily: FONTS.body,
  },
  bellDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: COLORS.bg,
  },

  welcomeBlock: {
    paddingHorizontal: 22,
    marginTop: 36,
  },
  eyebrow: {
    fontSize: 10,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: COLORS.accent,
  },
  eyebrowDim: {
    fontSize: 10,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
  },
  serifHero: {
    fontFamily: FONTS.serif,
    fontSize: 34,
    fontWeight: '400',
    color: COLORS.textPrimary,
    letterSpacing: -0.5,
    lineHeight: 38,
    marginTop: 10,
  },
  serifAccent: {
    color: COLORS.accent,
    fontFamily: FONTS.serifItalic,
  },
  lede: {
    marginTop: 12,
    fontSize: 12.5,
    color: COLORS.textSecondary,
    lineHeight: 19,
    fontFamily: FONTS.body,
  },

  weddingCard: {
    marginHorizontal: 22,
    marginTop: 24,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  weddingHero: {
    height: 100,
    padding: 16,
    backgroundColor: COLORS.bgElevated,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    justifyContent: 'space-between',
  },
  livePillRow: { flexDirection: 'row' },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: COLORS.successBg,
    borderWidth: 1,
    borderColor: 'rgba(62,157,124,0.25)',
  },
  liveDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.success,
  },
  livePillText: {
    fontSize: 10.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.success,
    letterSpacing: 0.3,
  },
  weddingCouple: {
    fontFamily: FONTS.serif,
    fontSize: 22,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  weddingAmp: {
    color: COLORS.accent,
  },
  weddingMeta: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  weddingStatsRow: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  weddingStatGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  statN: {
    fontFamily: FONTS.headingMedium,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  statL: {
    fontSize: 9.5,
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    fontFamily: FONTS.body,
  },
  statDivider: {
    width: 1,
    height: 26,
    backgroundColor: COLORS.border,
  },

  sessionsBlock: {
    paddingHorizontal: 22,
    marginTop: 22,
  },
  sessionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 10,
    gap: 8,
  },
  compactCard: {
    width: '48.5%',
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 14,
  },
  compactLabel: {
    marginTop: 10,
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  compactSub: {
    marginTop: 2,
    fontSize: 10.5,
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
  },
});
