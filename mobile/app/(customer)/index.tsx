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

  const initials = (userDoc?.name ?? '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '?';
  const showTopAction =
    !!topAction &&
    !(activeWedding && topAction.href === `/(customer)/wedding/${activeWedding.wedding.id}`);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: layout.tabClear + 24,
          paddingTop: Math.max(insets.top + 8, 50),
        }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
      >
        {/* Header: who you are, one tap to your profile */}
        <View style={[styles.topRow, { paddingHorizontal: layout.pad }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>{greeting()}</Text>
            <Text style={styles.name} numberOfLines={1}>
              {firstName(userDoc?.name)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open your profile"
            onPress={() => router.push('/(customer)/profile')}
            style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
          >
            <Text style={styles.avatarText}>{initials}</Text>
          </Pressable>
        </View>

        {/* Quick actions: four round buttons, like a banking app */}
        <View style={[styles.quickRow, { paddingHorizontal: layout.pad }]}>
          {([
            ['Book a shoot', 'camera', () => router.push('/(customer)/book')],
            ['Wedding', 'heart', () => goToBook('wedding')],
            ['My shoots', 'images', () => router.push('/(customer)/bookings')],
            ['My weddings', 'albums', () => router.push('/(customer)/weddings')],
          ] as const).map(([label, icon, onPress]) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={onPress}
              style={({ pressed }) => [styles.quickItem, pressed && styles.pressed]}
            >
              <View style={styles.quickIcon}>
                <Ionicons name={icon} size={22} color={COLORS.accent} />
              </View>
              <Text style={styles.quickLabel} numberOfLines={2} maxFontSizeMultiplier={1.2}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>

        {isError ? (
          <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Couldn’t load your bookings</Text>
              <Text style={styles.cardBody}>Check your connection. Your enquiries and photos are safe.</Text>
              <GoldButton title="Try again" onPress={() => { void refetch(); }} style={{ marginTop: 16 }} />
            </View>
          </View>
        ) : isLoading ? (
          <View style={styles.loadingBlock}>
            <LoadingSkeleton width="100%" height={150} borderRadius={20} />
            <View style={{ height: 14 }} />
            <LoadingSkeleton width="100%" height={84} borderRadius={20} />
            <View style={{ height: 10 }} />
            <LoadingSkeleton width="100%" height={84} borderRadius={20} />
          </View>
        ) : (
          <>
            {/* The one thing to do next */}
            {showTopAction && topAction ? (
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
                <View style={styles.nextCard}>
                  <View style={styles.nextHeader}>
                    <View style={styles.nextDot} />
                    <Text style={styles.nextKicker}>Next step</Text>
                    <Text style={styles.nextContext} numberOfLines={1}>
                      {topAction.contextLabel}
                    </Text>
                  </View>
                  <Text style={styles.nextTitle}>{topAction.step.title}</Text>
                  {!!topAction.step.body && <Text style={styles.cardBody}>{topAction.step.body}</Text>}
                  {topAction.step.amountPaise ? (
                    <Text style={styles.nextAmount}>{formatPrice(topAction.step.amountPaise)}</Text>
                  ) : null}
                  <GoldButton
                    title={ctaLabelFor(topAction.step.action)}
                    onPress={() => router.push(topAction.href as never)}
                    style={{ marginTop: 18 }}
                  />
                </View>
              </View>
            ) : null}

            {activeWedding ? (
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
                <Text style={styles.sectionTitle}>Your wedding</Text>
                <WeddingCard
                  summary={activeWedding}
                  nextTitle={
                    topAction?.href === `/(customer)/wedding/${activeWedding.wedding.id}`
                      ? topAction.step.title
                      : null
                  }
                  onPress={() => router.push(`/(customer)/wedding/${activeWedding.wedding.id}` as never)}
                />
              </View>
            ) : null}

            {activeBookings.length > 0 ? (
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Your shoots</Text>
                  {activeBookings.length > 3 ? (
                    <Pressable accessibilityRole="link" onPress={() => router.push('/(customer)/bookings')} hitSlop={10}>
                      <Text style={styles.seeAllText}>See all</Text>
                    </Pressable>
                  ) : null}
                </View>
                <View style={styles.listCard}>
                  {activeBookings.slice(0, 3).map((b, i) => (
                    <BookingRow
                      key={b.booking.id}
                      summary={b}
                      first={i === 0}
                      onPress={() => router.push(`/(customer)/booking/${b.booking.id}` as never)}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {!activeWedding ? (
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
                <Pressable
                  onPress={() => goToBook('wedding')}
                  style={({ pressed }) => [styles.inviteCard, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Plan your wedding with us"
                >
                  <View style={styles.inviteIcon}>
                    <Ionicons name="heart" size={22} color={COLORS.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Planning a wedding?</Text>
                    <Text style={styles.cardBody}>Share your dates and functions. We send your price within 24 hours. Nothing to pay now.</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={COLORS.textTertiary} />
                </Pressable>
              </View>
            ) : null}

            <View style={styles.block}>
              <Text style={[styles.sectionTitle, { paddingHorizontal: layout.pad }]}>
                {hasLiveWork ? 'Book another shoot' : 'Book a shoot'}
              </Text>
              <ServiceGrid onPick={goToBook} pad={layout.pad} />
            </View>

            {!!studio.aboutText && (
              <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
                <Text style={styles.sectionTitle}>Behind the camera</Text>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{studio.ownerName || studio.name}</Text>
                  <Text style={styles.cardBody}>{studio.aboutText}</Text>
                </View>
              </View>
            )}

            <View style={[styles.block, { paddingHorizontal: layout.pad }]}>
              <HelpCard compact context="creating a quotation for a shoot" />
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function ServiceGrid({
  onPick,
  pad,
}: {
  onPick: (t: ServiceType) => void;
  pad: number;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: pad, gap: 10 }}
    >
      {SERVICE_TYPES.map((t) => (
        <Pressable
          key={t}
          onPress={() => onPick(t)}
          style={({ pressed }) => [styles.serviceCard, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`Book ${SERVICE_LABELS[t]}. ${SERVICE_PRICE[t]}`}
        >
          <View style={styles.serviceIcon}>
            <Ionicons name={SERVICE_ICON[t]} size={20} color={COLORS.textPrimary} />
          </View>
          <Text style={styles.serviceLabel} numberOfLines={2}>{SERVICE_LABELS[t]}</Text>
        </Pressable>
      ))}
    </ScrollView>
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
  const paidPct = money.totalPaise > 0 ? Math.max(0, Math.min(100, money.paidPct)) : 0;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.weddingCard, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Open the wedding of ${wedding.brideName} and ${wedding.groomName}`}
    >
      <View style={styles.weddingTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.weddingCouple} numberOfLines={2}>
            {wedding.brideName} & {wedding.groomName}
          </Text>
          <Text style={styles.weddingDate}>{date ? formatDate(date) : 'Date not fixed yet'}</Text>
        </View>
        {daysAway != null && daysAway > 0 ? (
          <View style={styles.countdown}>
            <Text style={styles.countdownValue}>{daysAway}</Text>
            <Text style={styles.countdownLabel}>{daysAway === 1 ? 'day' : 'days'}</Text>
          </View>
        ) : null}
      </View>

      {nextTitle ? (
        <View style={styles.weddingNextRow}>
          <View style={styles.nextDot} />
          <Text style={styles.weddingNext} numberOfLines={2}>{nextTitle}</Text>
        </View>
      ) : null}

      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${paidPct}%` }]} />
      </View>
      <View style={styles.weddingStats}>
        <Text style={styles.statText}>
          {money.totalPaise > 0 ? `${money.paidPct}% paid` : 'Price on its way'}
        </Text>
        <Text style={styles.statText}>
          {eventsTotal != null ? `${eventsDone} of ${eventsTotal} functions done` : ''}
        </Text>
      </View>

      <View style={styles.weddingOpen}>
        <Text style={styles.weddingOpenText}>Open wedding</Text>
        <Ionicons name="chevron-forward" size={18} color={COLORS.accent} />
      </View>
    </Pressable>
  );
}

function BookingRow({
  summary,
  onPress,
  first,
}: {
  summary: BookingSummary;
  onPress: () => void;
  first?: boolean;
}) {
  const { booking, step } = summary;
  const date = booking.eventDate?.toDate?.() ?? null;
  const urgent = step.tone === 'gold';

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.bookingRow, !first && styles.rowDivider, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${serviceTypeLabel(booking.serviceType)}. ${step.title}`}
    >
      <View style={styles.bookingIcon}>
        <Ionicons
          name={SERVICE_ICON[booking.serviceType] || 'camera-outline'}
          size={20}
          color={urgent ? COLORS.accent : COLORS.textPrimary}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.bookingTitle} numberOfLines={1}>
          {booking.customLabel || serviceTypeLabel(booking.serviceType)}
        </Text>
        <Text style={styles.bookingMeta} numberOfLines={1}>
          {date ? formatDate(date) : 'Date not fixed'}
        </Text>
        <Text style={[styles.bookingStep, urgent && styles.bookingStepUrgent]} numberOfLines={2}>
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
  block: { marginTop: 28 },
  loadingBlock: { paddingHorizontal: 20, marginTop: 28 },

  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  greeting: { fontFamily: FONTS.body, fontSize: TYPE.bodySm, color: COLORS.textSecondary },
  name: { fontFamily: FONTS.heading, fontSize: 30, color: COLORS.textPrimary, letterSpacing: -0.6, marginTop: 2 },
  avatar: {
    width: 46, height: 46, borderRadius: 23, backgroundColor: COLORS.bgElevated,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontFamily: FONTS.headingMedium, fontSize: 16, color: COLORS.textPrimary },

  quickRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 24, gap: 8 },
  quickItem: { flex: 1, alignItems: 'center', gap: 8, minHeight: TAP_MIN },
  quickIcon: {
    width: 58, height: 58, borderRadius: 29, backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border,
    alignItems: 'center', justifyContent: 'center',
  },
  quickLabel: { fontFamily: FONTS.bodyMedium, fontSize: 12.5, color: COLORS.textPrimary, textAlign: 'center' },

  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontFamily: FONTS.headingMedium, fontSize: 18, color: COLORS.textPrimary, marginBottom: 12 },
  seeAllText: { fontFamily: FONTS.bodySemiBold, fontSize: TYPE.bodySm, color: COLORS.accent, marginBottom: 12 },

  card: {
    backgroundColor: COLORS.bgCard, borderRadius: RADIUS.lg, padding: 20,
    borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border,
  },
  cardTitle: { fontFamily: FONTS.headingMedium, fontSize: 17, color: COLORS.textPrimary },
  cardBody: { fontFamily: FONTS.body, fontSize: TYPE.body, lineHeight: 22, color: COLORS.textSecondary, marginTop: 6 },

  // The one highlighted card on the screen: a soft gold tint.
  nextCard: {
    backgroundColor: COLORS.accentBgSofter, borderRadius: RADIUS.lg, padding: 20,
    borderWidth: 1, borderColor: 'rgba(201,168,76,0.28)',
  },
  nextHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nextDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.accent },
  nextKicker: { fontFamily: FONTS.bodySemiBold, fontSize: 13, color: COLORS.accent },
  nextContext: { flex: 1, fontFamily: FONTS.body, fontSize: 13, color: COLORS.textSecondary, textAlign: 'right' },
  nextTitle: { fontFamily: FONTS.heading, fontSize: 22, color: COLORS.textPrimary, letterSpacing: -0.3, marginTop: 12 },
  nextAmount: { fontFamily: FONTS.heading, fontSize: 26, color: COLORS.textPrimary, marginTop: 10 },

  weddingCard: {
    backgroundColor: COLORS.bgCard, borderRadius: RADIUS.lg, padding: 20,
    borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border,
  },
  weddingTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  weddingCouple: { fontFamily: FONTS.heading, fontSize: 22, color: COLORS.textPrimary, letterSpacing: -0.3 },
  weddingDate: { fontFamily: FONTS.body, fontSize: TYPE.bodySm, color: COLORS.textSecondary, marginTop: 4 },
  countdown: {
    minWidth: 62, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 14,
    backgroundColor: COLORS.bgElevated, alignItems: 'center',
  },
  countdownValue: { fontFamily: FONTS.heading, fontSize: 22, color: COLORS.textPrimary },
  countdownLabel: { fontFamily: FONTS.body, fontSize: 12, color: COLORS.textSecondary },
  weddingNextRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 },
  weddingNext: { flex: 1, fontFamily: FONTS.bodySemiBold, fontSize: TYPE.body, color: COLORS.textPrimary },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: COLORS.bgElevated, marginTop: 18, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: COLORS.accent },
  weddingStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, gap: 12 },
  statText: { fontFamily: FONTS.body, fontSize: 13, color: COLORS.textSecondary },
  weddingOpen: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    marginTop: 18, minHeight: 48, borderRadius: RADIUS.md, backgroundColor: COLORS.bgElevated,
  },
  weddingOpenText: { fontFamily: FONTS.bodySemiBold, fontSize: TYPE.body, color: COLORS.textPrimary },

  listCard: {
    backgroundColor: COLORS.bgCard, borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border, overflow: 'hidden',
  },
  bookingRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 16, minHeight: 76 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.border },
  bookingIcon: {
    width: 44, height: 44, borderRadius: 12, backgroundColor: COLORS.bgElevated,
    alignItems: 'center', justifyContent: 'center',
  },
  bookingTitle: { fontFamily: FONTS.bodySemiBold, fontSize: 16, color: COLORS.textPrimary },
  bookingMeta: { fontFamily: FONTS.body, fontSize: 13.5, color: COLORS.textSecondary, marginTop: 2 },
  bookingStep: { fontFamily: FONTS.bodyMedium, fontSize: 13.5, color: COLORS.textSecondary, marginTop: 4 },
  bookingStepUrgent: { color: COLORS.accent },

  inviteCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg, padding: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border,
  },
  inviteIcon: {
    width: 48, height: 48, borderRadius: 14, backgroundColor: COLORS.accentBg,
    alignItems: 'center', justifyContent: 'center',
  },

  serviceCard: {
    width: 112, minHeight: 112, padding: 14, borderRadius: RADIUS.lg, backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border, justifyContent: 'space-between',
  },
  serviceIcon: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: COLORS.bgElevated,
    alignItems: 'center', justifyContent: 'center',
  },
  serviceLabel: { fontFamily: FONTS.bodySemiBold, fontSize: 14, color: COLORS.textPrimary, marginTop: 12 },
});
