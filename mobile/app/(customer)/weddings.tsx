import { calendarDaysUntil } from '../../lib/workflow';
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import {
  useCustomerSummary,
  type WeddingSummary,
} from '../../hooks/useCustomerSummary';
import {
  COLORS,
  FONTS,
  MAX_FONT_SCALE,
  RADIUS,
  TYPE,
  formatDate,
  WEDDING_STATUS_COLORS,
  WEDDING_STATUS_LABELS,
} from '../../constants';
import { GoldButton, HelpCard } from '../../components/ui';
import ProgressBar from '../../components/ui/ProgressBar';
import SectionTitle from '../../components/ui/SectionTitle';
import { useScreenLayout } from '../../lib/layout';
import { customerWeddingStatusLabel } from '../../lib/nextStep';
import type { WeddingDocument, WeddingStatus } from '../../types';

/** Only fully delivered weddings are finished; "completed" still owes photos. */
function isPast(w: WeddingDocument): boolean {
  return w.status === 'delivered';
}

/** Where the wedding sits on the 5-step journey shown on the detail screen. */
const JOURNEY: { label: string; statuses: WeddingStatus[] }[] = [
  { label: 'Enquiry', statuses: ['inquiry'] },
  { label: 'Price quote', statuses: ['quotation_sent', 'quotation_accepted'] },
  { label: 'Booking amount', statuses: ['advance_pending'] },
  { label: 'Confirmed', statuses: ['active', 'completed'] },
  { label: 'Delivered', statuses: ['delivered'] },
];

function journeyStep(status: WeddingStatus): { step: number; label: string } {
  const index = JOURNEY.findIndex((j) => j.statuses.includes(status));
  const i = index < 0 ? 0 : index;
  return { step: i + 1, label: JOURNEY[i].label };
}

export default function WeddingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const layout = useScreenLayout();
  const { data, isLoading, isError, refetch } = useCustomerSummary();

  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const weddings = data?.weddings ?? [];
  const active = weddings.filter((w) => !isPast(w.wedding) && w.wedding.status !== 'cancelled');
  const enquiries = active.filter(w => ['inquiry','quotation_sent','quotation_accepted','advance_pending'].includes(w.wedding.status));
  const confirmed = active.filter(w => w.wedding.status === 'active');
  const photosPending = active.filter(w => w.wedding.status === 'completed');
  const past = weddings.filter((w) => isPast(w.wedding) || w.wedding.status === 'cancelled');
  const loadError = isError
    ? 'Could not load your weddings. Pull down to try again.'
    : null;

  if (isLoading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={COLORS.accent} />
      </View>
    );
  }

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
          paddingTop: Math.max(insets.top + 6, 48),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.accent}
          />
        }
      >
        <View style={styles.headerBlock}>
          <Text style={styles.screenTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Weddings
          </Text>
          <Text style={styles.lede} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {active.length === 1
              ? `${active[0].wedding.brideName} & ${active[0].wedding.groomName}`
              : active.length > 1
                ? `${active.length} weddings with the studio`
                : 'Tell us about the couple when you are ready.'}
          </Text>
        </View>

        {loadError ? (
          <View style={styles.errorBox}>
            <Ionicons name="cloud-offline-outline" size={18} color={COLORS.error} />
            <Text style={styles.error} maxFontSizeMultiplier={MAX_FONT_SCALE}>{loadError}</Text>
          </View>
        ) : null}

        {active.length === 0 ? (
          <EmptyWeddings
            onCreate={() => router.push('/(customer)/wedding-inquiry')}
          />
        ) : (
          <View style={styles.cardsBlock}>
            {[
              { label: 'Enquiries', hint: 'Awaiting confirmation', items: enquiries },
              { label: 'Confirmed', hint: undefined, items: confirmed },
              { label: 'Photos on the way', hint: 'Functions are done', items: photosPending },
            ]
              .filter((group) => group.items.length > 0)
              .map((group, index) => (
                <View key={group.label} style={index > 0 ? styles.groupGap : undefined}>
                  <SectionTitle title={group.label} subtitle={group.hint} />
                  <View style={{ gap: 12 }}>
                    {group.items.map((w) => (
                      <WeddingCard
                        key={w.wedding.id}
                        summary={w}
                        onPress={() => router.push(`/(customer)/wedding/${w.wedding.id}` as never)}
                      />
                    ))}
                  </View>
                </View>
              ))}
          </View>
        )}

        {past.length > 0 ? (
          <View style={[styles.cardsBlock, styles.groupGap]}>
            <SectionTitle title="Finished" />
            <View style={styles.pastList}>
              {past.map((w, index) => (
                <PastWeddingRow
                  key={w.wedding.id}
                  wedding={w.wedding}
                  first={index === 0}
                  onPress={() =>
                    router.push(`/(customer)/wedding/${w.wedding.id}` as never)
                  }
                />
              ))}
            </View>
          </View>
        ) : null}

        {active.length === 0 ? (
          <HelpCard context="my wedding booking" style={styles.helpBlock} />
        ) : null}
      </ScrollView>
    </View>
  );
}

function EmptyWeddings({ onCreate }: { onCreate: () => void }) {
  return (
    <View style={styles.cardsBlock}>
      <View style={styles.emptyCard}>
        <View style={styles.emptyIcon}>
          <Ionicons name="heart-outline" size={26} color={COLORS.textPrimary} />
        </View>
        <Text style={styles.emptyTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Tell us about your wedding
        </Text>
        <Text style={styles.emptySub} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Share your dates and which events you want covered. We will send you a
          price within one day. You do not pay anything now.
        </Text>
        <GoldButton
          title="Start"
          icon="arrow-forward"
          onPress={onCreate}
          style={styles.emptyCta}
        />
      </View>
    </View>
  );
}

function StatusChip({ status }: { status: WeddingStatus }) {
  const color = WEDDING_STATUS_COLORS[status] ?? COLORS.textSecondary;
  const label = customerWeddingStatusLabel(status, WEDDING_STATUS_LABELS[status]);
  return (
    <View style={[styles.chip, { backgroundColor: `${color}24` }]}>
      <Text style={[styles.chipText, { color }]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {label}
      </Text>
    </View>
  );
}

function WeddingCard({
  summary,
  onPress,
}: {
  summary: WeddingSummary;
  onPress: () => void;
}) {
  const { wedding, money, eventsTotal, eventsDone, step } = summary;
  const date = wedding.weddingDate?.toDate?.() ?? null;
  const days = calendarDaysUntil(date);
  const journey = journeyStep(wedding.status as WeddingStatus);

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => {
        try {
          Haptics.selectionAsync().catch(() => {});
        } catch {
          /* noop */
        }
        onPress();
      }}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`${wedding.brideName} and ${wedding.groomName}. ${step.title}`}
      accessibilityHint="Opens your wedding"
    >
      <View style={styles.cardTop}>
        <StatusChip status={wedding.status as WeddingStatus} />
        {days != null && days >= 0 ? (
          <Text style={styles.daysText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {days === 0 ? 'Today' : `${days} ${days === 1 ? 'day' : 'days'} to go`}
          </Text>
        ) : null}
      </View>

      <View style={styles.cardHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.couple} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {wedding.brideName} & {wedding.groomName}
          </Text>
          <Text style={styles.cardMeta} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {date ? formatDate(date) : 'Date not fixed yet'}
            {wedding.primaryLocation ? ` · ${wedding.primaryLocation}` : ''}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={COLORS.textTertiary} />
      </View>

      <View style={styles.nextRow}>
        <Ionicons name="arrow-forward-circle" size={18} color={COLORS.accent} />
        <Text style={styles.cardStep} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {step.title}
        </Text>
      </View>

      <ProgressBar step={journey.step} total={JOURNEY.length} label={journey.label} style={styles.progress} />

      <View style={styles.statsRow}>
        <Stat
          label="Paid"
          value={money.totalPaise > 0 ? `${money.paidPct}%` : '—'}
        />
        <Stat
          label="Functions done"
          value={eventsTotal != null ? `${eventsDone}/${eventsTotal}` : '—'}
        />
      </View>
      <Text style={styles.sharedHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Shared login · Bride and Groom tabs inside
      </Text>
    </TouchableOpacity>
  );
}

function PastWeddingRow({
  wedding,
  onPress,
  first,
}: {
  wedding: WeddingDocument;
  onPress: () => void;
  first?: boolean;
}) {
  const date = wedding.weddingDate?.toDate?.() ?? null;
  const statusLabel = customerWeddingStatusLabel(wedding.status, WEDDING_STATUS_LABELS[wedding.status as WeddingStatus]);
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[styles.pastRow, !first && styles.pastDivider]}
      accessibilityRole="button"
      accessibilityLabel={`${wedding.brideName} and ${wedding.groomName}, ${statusLabel}`}
    >
      <View style={styles.pastIconWrap}>
        <Ionicons
          name={wedding.status === 'cancelled' ? 'close-circle-outline' : 'checkmark-done-outline'}
          size={19}
          color={COLORS.textPrimary}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.pastRowTitle} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {wedding.brideName} & {wedding.groomName}
        </Text>
        <Text style={styles.pastSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {date ? formatDate(date) : 'Date —'} · {statusLabel}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
    </TouchableOpacity>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statValue} maxFontSizeMultiplier={MAX_FONT_SCALE}>{value}</Text>
      <Text style={styles.statLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  headerBlock: {
    paddingHorizontal: 20,
  },
  screenTitle: {
    fontFamily: FONTS.heading,
    fontSize: TYPE.hero,
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
  },
  lede: {
    marginTop: 6,
    fontSize: TYPE.body,
    color: COLORS.textSecondary,
    lineHeight: 22,
    fontFamily: FONTS.body,
  },
  errorBox: {
    marginHorizontal: 20,
    marginTop: 16,
    padding: 14,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.errorBg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  error: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: TYPE.bodySm,
    fontFamily: FONTS.body,
  },

  cardsBlock: {
    paddingHorizontal: 20,
    marginTop: 24,
  },
  groupGap: { marginTop: 28 },

  card: {
    padding: 18,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  chipText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
  },
  daysText: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 13.5,
    color: COLORS.textSecondary,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  couple: {
    fontFamily: FONTS.heading,
    fontSize: 21,
    lineHeight: 27,
    letterSpacing: -0.3,
    color: COLORS.textPrimary,
  },
  cardMeta: {
    fontSize: TYPE.bodySm,
    lineHeight: 20,
    color: COLORS.textSecondary,
    marginTop: 4,
    fontFamily: FONTS.body,
  },
  nextRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
  },
  cardStep: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  progress: { marginTop: 16 },
  sharedHint: {
    marginTop: 12,
    fontSize: TYPE.caption,
    color: COLORS.textTertiary,
    fontFamily: FONTS.body,
  },

  statsRow: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  statValue: {
    fontFamily: FONTS.headingMedium,
    fontSize: 19,
    color: COLORS.textPrimary,
  },
  statLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
    marginTop: 2,
  },

  emptyCard: {
    padding: 24,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.section,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  emptySub: {
    marginTop: 8,
    fontSize: TYPE.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    fontFamily: FONTS.body,
  },
  emptyCta: {
    marginTop: 20,
    alignSelf: 'stretch',
  },

  pastList: {
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
  },
  pastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 68,
    paddingVertical: 12,
  },
  pastDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  pastRowTitle: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  pastIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pastSub: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 2,
    fontFamily: FONTS.body,
  },
  helpBlock: {
    marginHorizontal: 20,
    marginTop: 28,
  },
});
