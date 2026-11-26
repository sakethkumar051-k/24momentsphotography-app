import { calendarDaysUntil } from '../../lib/workflow';
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  StatusBar,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

import { useAuth } from '../../hooks/useAuth';
import { useStudioContact } from '../../hooks/useStudioContact';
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
import { GoldButton, HelpCard, LoadingSkeleton } from '../../components/ui';
import { useScreenLayout } from '../../lib/layout';
import { serviceTypeLabel } from '../../lib/serviceTypeLabel';
import type { ServiceType } from '../../types';

const SERVICE_TYPES: ServiceType[] = [
  'wedding',
  'portrait',
  'event',
  'birthday_pre_shoot',
  'birthday_shoot',
  'cradle_shoot',
  'maternity',
  'newborn',
  'corporate',
  'other',
];

const SERVICE_PRICE: Record<ServiceType, string> = {
  wedding: 'We will send a price',
  portrait: 'We will send a price',
  event: 'We will send a price',
  birthday_pre_shoot: 'We will send a price',
  birthday_shoot: 'We will send a price',
  cradle_shoot: 'We will send a price',
  corporate: 'We will send a price',
  maternity: 'We will send a price',
  newborn: 'We will send a price',
  other: 'We will send a price',
};

const SERVICE_ICON: Record<ServiceType, keyof typeof Ionicons.glyphMap> = {
  wedding: 'heart',
  portrait: 'person',
  event: 'sparkles',
  birthday_pre_shoot: 'camera',
  birthday_shoot: 'gift',
  cradle_shoot: 'happy',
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
  const layout = useScreenLayout();
  const { userDoc } = useAuth();
  const studio = useStudioContact();
  const { data, isLoading, isError, refetch } = useCustomerSummary();

  const [refreshing, setRefreshing] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      void Haptics.selectionAsync().catch(() => {});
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
      void Haptics.selectionAsync().catch(() => {});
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
          paddingBottom: layout.tabClear + 24,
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
        <View style={[styles.topRow, { paddingHorizontal: layout.pad }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{greeting()}</Text>
            <Text style={styles.name} numberOfLines={1}>
              {firstName(userDoc?.name)}
            </Text>
          </View>
        </View>

        {!!studio.aboutText && <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
          <Text style={styles.blockLabel}>BEHIND THE CAMERA</Text>
          <View style={styles.actionCard}>
            <Text style={styles.actionTitle}>{studio.ownerName || studio.name}</Text>
            <Text style={styles.actionBody}>{studio.aboutText}</Text>
          </View>
        </View>}

        <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
          <Text style={styles.blockLabel}>Shortcuts</Text>
          <View style={styles.grid}>
            {([
              ['New enquiry', 'add-circle-outline', '/(customer)/book'],
              ['My shoots', 'camera-outline', '/(customer)/bookings'],
              ['My weddings', 'heart-outline', '/(customer)/weddings'],
            ] as const).map(([label, icon, path]) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(path)} style={({ pressed }) => [styles.serviceCard, pressed && styles.pressed]}>
              <Ionicons name={icon} size={22} color={COLORS.accent} />
              <Text style={styles.serviceLabel}>{label}</Text>
            </Pressable>)}
          </View>
          <HelpCard compact context="creating a quotation for a shoot" style={{ marginTop: 12 }} />
        </View>

        {isError ? <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
          <Text style={styles.actionBody}>We couldn’t load your bookings. Your saved enquiries and photos are still available.</Text>
          <GoldButton title="Try again" onPress={() => { void refetch(); }} style={{ marginTop: 14 }} />
        </View> : isLoading ? (
          <View style={styles.loadingBlock}>
            <LoadingSkeleton width="100%" height={22} borderRadius={8} />
            <View style={{ height: 14 }} />
            <LoadingSkeleton width="70%" height={34} borderRadius={8} />
            <View style={{ height: 22 }} />
            <LoadingSkeleton width="100%" height={180} borderRadius={16} />
          </View>
        ) : (
          <>
            {activeWedding ? (
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
                <Text style={styles.blockLabel}>Your wedding</Text>
                <WeddingCard
                  summary={activeWedding}
                  nextTitle={
                    topAction?.href === `/(customer)/wedding/${activeWedding.wedding.id}`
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
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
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
                  <Text style={styles.inviteKicker}>ENQUIRY</Text>
                  <Text style={styles.inviteTitle}>
                    Tell us about your wedding
                  </Text>
                  <Text style={styles.inviteBody}>
                    Share dates and events. We'll send your price within 24 hours.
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

            {/* Always show the one next action, unless the wedding card
                above is already showing that same step. */}
            {topAction &&
            !(activeWedding && topAction.href === `/(customer)/wedding/${activeWedding.wedding.id}`) ? (
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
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
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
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
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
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
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
                <Text style={styles.blockLabel}>Book a shoot</Text>
                <ServiceGrid onPick={goToBook} />
              </View>
            )}

            {!hasLiveWork ? (
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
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
  const daysAway = calendarDaysUntil(date);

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
        {daysAway != null && daysAway > 0 ? ` · ${daysAway} ${daysAway === 1 ? 'day' : 'days'} to go` : ''}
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
      accessibilityLabel={`${serviceTypeLabel(booking.serviceType)}. ${step.title}`}
    >
      <View style={styles.bookingIcon}>
        <Ionicons
          name={SERVICE_ICON[booking.serviceType] || 'camera-outline'}
          size={20}
          color={COLORS.textSecondary}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.bookingTitle}>
          {serviceTypeLabel(booking.serviceType)}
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
