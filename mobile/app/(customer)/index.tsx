import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  StatusBar,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

import { useAuth } from '../../hooks/useAuth';
import { useNotifications } from '../../hooks/useNotifications';
import {
  useCustomerSummary,
  type BookingSummary,
  type WeddingSummary,
} from '../../hooks/useCustomerSummary';
import {
  COLORS,
  FONTS,
  RADIUS,
  SERVICE_LABELS,
  TAP_MIN,
  TYPE,
  formatDate,
  formatPrice,
} from '../../constants';
import { GoldButton, HelpCard } from '../../components/ui';
import type { ServiceType } from '../../types';

const SERVICE_TYPES: ServiceType[] = [
  'wedding',
  'portrait',
  'event',
  'maternity',
  'newborn',
  'corporate',
  'other',
];

const SERVICE_PRICE: Record<ServiceType, string> = {
  wedding: 'Starts at ₹1,50,000',
  portrait: 'Starts at ₹8,000',
  event: 'Starts at ₹15,000',
  corporate: 'Starts at ₹12,000',
  maternity: 'Starts at ₹10,000',
  newborn: 'Starts at ₹10,000',
  other: 'We will send a price',
};

const SERVICE_ICON: Record<ServiceType, keyof typeof Ionicons.glyphMap> = {
  wedding: 'heart',
  portrait: 'person',
  event: 'sparkles',
  corporate: 'briefcase',
  maternity: 'flower',
  newborn: 'happy',
  other: 'image',
};

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function firstName(full?: string | null): string {
  const name = (full ?? '').trim().split(' ')[0];
  return name || 'there';
}

function ctaLabelFor(action: string | null): string {
  switch (action) {
    case 'accept_quote':
      return 'See the price';
    case 'pay_studio_cash':
      return 'See amount due';
    case 'rate':
      return 'Rate us';
    case 'view_photos':
      return 'See photos';
    default:
      return 'Open';
  }
}

export default function CustomerHomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userDoc } = useAuth();
  const { unreadCount } = useNotifications();
  const { data, isLoading, refetch } = useCustomerSummary();

  const [refreshing, setRefreshing] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      Haptics.selectionAsync();
    } catch {
      /* noop */
    }
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const goToBook = (serviceType: ServiceType) => {
    try {
      Haptics.selectionAsync();
    } catch {
      /* noop */
    }
    if (serviceType === 'wedding') {
      router.push('/(customer)/wedding-inquiry');
      return;
    }
    router.push({ pathname: '/(customer)/book', params: { serviceType } });
  };

  const topAction = data?.topAction ?? null;
  const activeWedding = data?.activeWedding ?? null;
  const activeBookings = data?.activeBookings ?? [];
  const hasLiveWork = !!activeWedding || activeBookings.length > 0;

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
          paddingBottom: 150,
          paddingTop: Math.max(insets.top + 8, 50),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.accent}
          />
        }
      >
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{greeting()}</Text>
            <Text style={styles.name}>{firstName(userDoc?.name)}</Text>
          </View>
          <Pressable
            onPress={() => router.push('/(customer)/notifications')}
            style={({ pressed }) => [styles.bellBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={
              unreadCount > 0
                ? `Updates, ${unreadCount} unread`
                : 'Updates'
            }
          >
            <Ionicons
              name="notifications-outline"
              size={22}
              color={COLORS.textPrimary}
            />
            {unreadCount > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            )}
          </Pressable>
        </View>

        {isLoading ? (
          <View style={styles.loadingBlock}>
            <ActivityIndicator color={COLORS.accent} />
          </View>
        ) : (
          <>
            {activeWedding ? (
              <View style={styles.block}>
                <Text style={styles.blockLabel}>Your wedding</Text>
                <WeddingCard
                  summary={activeWedding}
                  nextTitle={
                    topAction?.href.includes('/wedding/')
                      ? topAction.step.title
                      : null
                  }
                  onPress={() =>
                    router.push(
                      `/(customer)/wedding/${activeWedding.wedding.id}` as never,
                    )
                  }
                />
              </View>
            ) : (
              <View style={styles.block}>
                <Text style={styles.blockLabel}>Planning a wedding?</Text>
                <Pressable
                  onPress={() => goToBook('wedding')}
                  style={({ pressed }) => [
                    styles.inviteCard,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Tell us about your wedding"
                >
                  <Text style={styles.inviteKicker}>INQUIRY</Text>
                  <Text style={styles.inviteTitle}>
                    Tell us about your wedding
                  </Text>
                  <Text style={styles.inviteBody}>
                    Share dates and events. We send a price within one day.
                    Nothing to pay now.
                  </Text>
                  <View style={styles.inviteCta}>
                    <Text style={styles.inviteCtaText}>Start</Text>
                    <Ionicons
                      name="arrow-forward"
                      size={18}
                      color="#1a1408"
                    />
                  </View>
                </Pressable>
              </View>
            )}

            {topAction && !activeWedding ? (
              <View style={styles.block}>
                <Text style={styles.blockLabel}>Do this next</Text>
                <View style={styles.actionCard}>
                  <Text style={styles.actionContext} numberOfLines={1}>
                    {topAction.contextLabel}
                  </Text>
                  <Text style={styles.actionTitle}>
                    {topAction.step.title}
                  </Text>
                  {!!topAction.step.body && (
                    <Text style={styles.actionBody}>
                      {topAction.step.body}
                    </Text>
                  )}
                  {topAction.step.amountPaise ? (
                    <Text style={styles.actionAmount}>
                      {formatPrice(topAction.step.amountPaise)}
                    </Text>
                  ) : null}
                  <GoldButton
                    title={ctaLabelFor(topAction.step.action)}
                    onPress={() => router.push(topAction.href as never)}
                    style={{ marginTop: 18 }}
                  />
                </View>
              </View>
            ) : null}

            {activeBookings.length > 0 ? (
              <View style={styles.block}>
                <Text style={styles.blockLabel}>Your shoots</Text>
                <View style={{ gap: 10 }}>
                  {activeBookings.slice(0, 4).map((b) => (
                    <BookingRow
                      key={b.booking.id}
                      summary={b}
                      onPress={() =>
                        router.push(
                          `/(customer)/booking/${b.booking.id}` as never,
                        )
                      }
                    />
                  ))}
                </View>
                {activeBookings.length > 4 && (
                  <Pressable
                    onPress={() => router.push('/(customer)/bookings')}
                    style={({ pressed }) => [
                      styles.seeAll,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.seeAllText}>
                      See all {activeBookings.length} shoots
                    </Text>
                  </Pressable>
                )}
              </View>
            ) : null}

            {hasLiveWork ? (
              <View style={styles.block}>
                <Pressable
                  onPress={() => setShopOpen((v) => !v)}
                  style={({ pressed }) => [
                    styles.shopToggle,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: shopOpen }}
                >
                  <Text style={styles.shopToggleText}>Book another shoot</Text>
                  <Ionicons
                    name={shopOpen ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={COLORS.textSecondary}
                  />
                </Pressable>
                {shopOpen ? <ServiceGrid onPick={goToBook} /> : null}
              </View>
            ) : (
              <View style={styles.block}>
                <Text style={styles.blockLabel}>Book a shoot</Text>
                <ServiceGrid onPick={goToBook} />
              </View>
            )}

            {!hasLiveWork ? (
              <View style={styles.block}>
                <HelpCard />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function ServiceGrid({
  onPick,
}: {
  onPick: (t: ServiceType) => void;
}) {
  return (
    <View style={styles.grid}>
      {SERVICE_TYPES.map((t) => (
        <Pressable
          key={t}
          onPress={() => onPick(t)}
          style={({ pressed }) => [
            styles.serviceCard,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Book ${SERVICE_LABELS[t]}. ${SERVICE_PRICE[t]}`}
        >
          <Ionicons
            name={SERVICE_ICON[t]}
            size={20}
            color={COLORS.textSecondary}
          />
          <Text style={styles.serviceLabel}>{SERVICE_LABELS[t]}</Text>
          <Text style={styles.servicePrice}>{SERVICE_PRICE[t]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function WeddingCard({
  summary,
  nextTitle,
  onPress,
}: {
  summary: WeddingSummary;
  nextTitle?: string | null;
  onPress: () => void;
}) {
  const { wedding, money, eventsTotal, eventsDone } = summary;
  const date = wedding.weddingDate?.toDate?.() ?? null;
  const daysAway = date
    ? Math.ceil((date.getTime() - Date.now()) / 86400000)
    : null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.weddingCard, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Open the wedding of ${wedding.brideName} and ${wedding.groomName}`}
    >
      <Text style={styles.weddingCouple}>
        {wedding.brideName} <Text style={styles.amp}>&</Text>{' '}
        {wedding.groomName}
      </Text>
      <Text style={styles.weddingDate}>
        {date ? formatDate(date) : 'Date not fixed yet'}
        {daysAway != null && daysAway > 0 ? ` · ${daysAway} days to go` : ''}
      </Text>

      {nextTitle ? (
        <Text style={styles.weddingNext} numberOfLines={2}>
          {nextTitle}
        </Text>
      ) : null}

      <View style={styles.weddingStats}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>
            {money.totalPaise > 0 ? `${money.paidPct}%` : '—'}
          </Text>
          <Text style={styles.statLabel}>Paid</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statValue}>
            {eventsTotal != null ? `${eventsDone}/${eventsTotal}` : '—'}
          </Text>
          <Text style={styles.statLabel}>Events done</Text>
        </View>
      </View>

      <View style={styles.weddingOpen}>
        <Text style={styles.weddingOpenText}>Open wedding</Text>
        <Ionicons name="arrow-forward" size={18} color="#1a1408" />
      </View>
    </Pressable>
  );
}

function BookingRow({
  summary,
  onPress,
}: {
  summary: BookingSummary;
  onPress: () => void;
}) {
  const { booking, step } = summary;
  const date = booking.eventDate?.toDate?.() ?? null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.bookingRow, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${SERVICE_LABELS[booking.serviceType]} shoot. ${step.title}`}
    >
      <View style={styles.bookingIcon}>
        <Ionicons
          name={SERVICE_ICON[booking.serviceType]}
          size={20}
          color={COLORS.textSecondary}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.bookingTitle}>
          {SERVICE_LABELS[booking.serviceType]}
        </Text>
        <Text style={styles.bookingMeta}>
          {date ? formatDate(date) : 'Date not fixed'}
        </Text>
        <Text
          style={[
            styles.bookingStep,
            step.tone === 'gold' && styles.bookingStepUrgent,
          ]}
          numberOfLines={2}
        >
          {step.title}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={COLORS.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  pressed: { opacity: 0.75 },

  topRow: {
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  greeting: {
    fontFamily: FONTS.serifItalic,
    fontSize: TYPE.body,
    color: COLORS.textSecondary,
  },
  name: {
    fontFamily: FONTS.heading,
    fontSize: TYPE.hero,
    color: COLORS.textPrimary,
    marginTop: 2,
    letterSpacing: -0.5,
  },
  bellBtn: {
    width: TAP_MIN,
    height: TAP_MIN,
    borderRadius: TAP_MIN / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  bellBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.bgCard,
  },
  bellBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontFamily: FONTS.bodySemiBold,
  },

  loadingBlock: {
    paddingVertical: 60,
    alignItems: 'center',
  },

  block: {
    paddingHorizontal: 20,
    marginTop: 28,
  },
  blockLabel: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.caption,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
    marginBottom: 12,
  },

  actionCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.bgCard,
    padding: 20,
  },
  actionContext: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.caption,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
  },
  actionTitle: {
    marginTop: 8,
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.title,
    lineHeight: 29,
    color: COLORS.textPrimary,
  },
  actionBody: {
    marginTop: 9,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 23,
    color: COLORS.textSecondary,
  },
  actionAmount: {
    marginTop: 14,
    fontFamily: FONTS.heading,
    fontSize: 28,
    color: COLORS.textPrimary,
  },

  weddingCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    padding: 20,
  },
  weddingCouple: {
    fontFamily: FONTS.serif,
    fontSize: 26,
    color: COLORS.textPrimary,
  },
  amp: { color: COLORS.accent, fontFamily: FONTS.serifItalic },
  weddingDate: {
    marginTop: 6,
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    color: COLORS.textSecondary,
  },
  weddingNext: {
    marginTop: 12,
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.body,
    color: COLORS.textPrimary,
    lineHeight: 22,
  },
  weddingStats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  stat: { flex: 1 },
  statValue: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.title,
    color: COLORS.textPrimary,
  },
  statLabel: {
    marginTop: 3,
    fontFamily: FONTS.body,
    fontSize: TYPE.caption,
    color: COLORS.textSecondary,
  },
  statDivider: {
    width: 1,
    height: 36,
    backgroundColor: COLORS.border,
    marginHorizontal: 16,
  },
  weddingOpen: {
    marginTop: 18,
    minHeight: TAP_MIN,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  weddingOpenText: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.button,
    color: '#1a1408',
  },

  inviteCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    padding: 20,
  },
  inviteKicker: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.caption,
    letterSpacing: 1.4,
    color: COLORS.accent,
    marginBottom: 8,
  },
  inviteTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.section,
    color: COLORS.textPrimary,
  },
  inviteBody: {
    marginTop: 8,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 23,
    color: COLORS.textSecondary,
  },
  inviteCta: {
    marginTop: 18,
    minHeight: TAP_MIN,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  inviteCtaText: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.button,
    color: '#1a1408',
  },

  bookingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    minHeight: TAP_MIN,
  },
  bookingIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bgElevated,
  },
  bookingTitle: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.bodyLg,
    color: COLORS.textPrimary,
  },
  bookingMeta: {
    marginTop: 2,
    fontFamily: FONTS.body,
    fontSize: TYPE.caption,
    color: COLORS.textSecondary,
  },
  bookingStep: {
    marginTop: 6,
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.bodySm,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  bookingStepUrgent: {
    color: COLORS.textPrimary,
  },

  seeAll: {
    marginTop: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seeAllText: {
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.body,
    color: COLORS.textPrimary,
  },

  shopToggle: {
    minHeight: TAP_MIN,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  shopToggleText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.body,
    color: COLORS.textPrimary,
  },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  serviceCard: {
    width: '48%',
    minHeight: 110,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    padding: 16,
    justifyContent: 'center',
  },
  serviceLabel: {
    marginTop: 12,
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.bodyLg,
    color: COLORS.textPrimary,
  },
  servicePrice: {
    marginTop: 4,
    fontFamily: FONTS.body,
    fontSize: TYPE.caption,
    color: COLORS.textSecondary,
  },
});
