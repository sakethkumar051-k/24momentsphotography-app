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
  TAP_MIN,
  TYPE,
  formatDate,
  WEDDING_STATUS_LABELS,
} from '../../constants';
import { HelpCard } from '../../components/ui';
import { useScreenLayout } from '../../lib/layout';
import { customerWeddingStatusLabel } from '../../lib/nextStep';
import type { WeddingDocument, WeddingStatus } from '../../types';

/** Only fully delivered weddings are finished; "completed" still owes photos. */
function isPast(w: WeddingDocument): boolean {
  return w.status === 'delivered';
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
          <Text style={styles.serifHero}>Weddings</Text>
          <Text style={styles.lede}>
            {active.length === 1
              ? `${active[0].wedding.brideName} & ${active[0].wedding.groomName}`
              : active.length > 1
                ? `${active.length} weddings with the studio`
                : 'Tell us about the couple when you are ready.'}
          </Text>
        </View>

        {loadError ? (
          <Text style={styles.error}>{loadError}</Text>
        ) : null}

        {active.length === 0 ? (
          <EmptyWeddings
            onCreate={() => router.push('/(customer)/wedding-inquiry')}
          />
        ) : (
          <View style={[styles.cardsBlock, { gap: 12 }]}>
            {[{label:'Enquiries · awaiting confirmation',items:enquiries},{label:'Confirmed bookings',items:confirmed},{label:'Functions done · photos on the way',items:photosPending}].filter(group=>group.items.length>0).map(group=><View key={group.label} style={{gap:12}}><Text style={styles.sectionEyebrow}>{group.label}</Text>{group.items.map(w=><WeddingCard key={w.wedding.id} summary={w} onPress={()=>router.push(`/(customer)/wedding/${w.wedding.id}` as never)}/>)}</View>)}
          </View>
        )}

        {past.length > 0 ? (
          <View style={[styles.cardsBlock, { marginTop: 22 }]}>
            <Text style={styles.sectionEyebrow}>Finished</Text>
            <View style={{ marginTop: 10, gap: 10 }}>
              {past.map((w) => (
                <PastWeddingRow
                  key={w.wedding.id}
                  wedding={w.wedding}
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
          onCreate();
        }}
        style={styles.emptyCard}
      >
        <View style={styles.emptyHeart}>
          <Ionicons name="heart" size={22} color={COLORS.accent} />
        </View>
        <Text style={styles.emptyTitle}>Tell us about your wedding</Text>
        <Text style={styles.emptySub}>
          Share your dates and which events you want covered. We will send you a
          price within one day. You do not pay anything now.
        </Text>
        <View style={styles.emptyCta}>
          <Text style={styles.emptyCtaText}>Start</Text>
          <Ionicons name="arrow-forward" size={18} color="#1a1408" />
        </View>
      </TouchableOpacity>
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
  const statusLabel = customerWeddingStatusLabel(wedding.status, WEDDING_STATUS_LABELS[wedding.status as WeddingStatus]);

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={onPress}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={`${wedding.brideName} and ${wedding.groomName}. ${step.title}`}
    >
      <View pointerEvents="none" style={styles.cardRadial} />

      <View style={styles.cardHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>{statusLabel}</Text>
          <Text style={styles.couple}>
            {wedding.brideName}{' '}
            <Text style={styles.serifAccent}>&</Text>{' '}
            {wedding.groomName}
          </Text>
          <Text style={styles.cardMeta}>
            {date ? formatDate(date) : 'Date not fixed yet'}
            {days != null && days > 0 ? ` · ${days} ${days === 1 ? 'day' : 'days'} to go` : ''}
          </Text>
          <Text style={styles.sharedHint}>
            Shared login · Bride and Groom tabs inside
          </Text>
        </View>
      </View>

      <Text style={styles.cardStep} numberOfLines={2}>
        {step.title}
      </Text>

      <View style={styles.statsRow}>
        <Stat
          label="Paid"
          value={money.totalPaise > 0 ? `${money.paidPct}%` : '—'}
        />
        <Stat
          label="Events done"
          value={eventsTotal != null ? `${eventsDone}/${eventsTotal}` : '—'}
        />
      </View>

      <View style={styles.openBtn}>
        <Text style={styles.openBtnText}>Open my wedding</Text>
        <Ionicons name="arrow-forward" size={18} color="#1a1408" />
      </View>
    </TouchableOpacity>
  );
}

function PastWeddingRow({
  wedding,
  onPress,
}: {
  wedding: WeddingDocument;
  onPress: () => void;
}) {
  const date = wedding.weddingDate?.toDate?.() ?? null;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={styles.pastRow}
    >
      <View style={styles.pastIconWrap}>
        <Ionicons
          name="archive-outline"
          size={14}
          color={COLORS.textSecondary}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.pastRowTitle} numberOfLines={1}>
          {wedding.brideName} & {wedding.groomName}
        </Text>
        <Text style={styles.pastSub}>
          {date ? formatDate(date) : 'Date —'} ·{' '}
          {customerWeddingStatusLabel(wedding.status, WEDDING_STATUS_LABELS[wedding.status as WeddingStatus])}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={14} color={COLORS.textTertiary} />
    </TouchableOpacity>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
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
    paddingHorizontal: 22,
  },
  eyebrow: {
    fontSize: TYPE.label,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
  },
  serifHero: {
    fontFamily: FONTS.heading,
    fontSize: TYPE.hero,
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  serifAccent: {
    color: COLORS.accent,
    fontFamily: FONTS.serifItalic,
  },
  lede: {
    marginTop: 10,
    fontSize: TYPE.body,
    color: COLORS.textSecondary,
    lineHeight: 23,
    fontFamily: FONTS.body,
  },
  error: {
    marginHorizontal: 22,
    marginTop: 16,
    color: COLORS.error,
    fontSize: TYPE.bodySm,
  },

  cardsBlock: {
    paddingHorizontal: 20,
    marginTop: 20,
  },

  card: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    position: 'relative',
  },
  cardRadial: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 200,
    height: 140,
    backgroundColor: 'rgba(201,168,76,0.08)',
    transform: [{ skewX: '-12deg' }, { translateX: 30 }],
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  couple: {
    fontFamily: FONTS.serif,
    fontSize: 25,
    color: COLORS.textPrimary,
    marginTop: 6,
    fontWeight: '500',
  },
  cardMeta: {
    fontSize: TYPE.bodySm,
    color: COLORS.textSecondary,
    marginTop: 5,
    fontFamily: FONTS.body,
  },
  cardStep: {
    marginTop: 14,
    fontSize: TYPE.body,
    lineHeight: 22,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  sharedHint: {
    marginTop: 8,
    fontSize: TYPE.caption,
    color: COLORS.textTertiary,
    fontFamily: FONTS.body,
  },

  statsRow: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  statValue: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.title,
    color: COLORS.textPrimary,
  },
  statLabel: {
    fontSize: TYPE.caption,
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
    marginTop: 3,
  },

  openBtn: {
    marginTop: 16,
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    minHeight: TAP_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  openBtnText: {
    color: '#1a1408',
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.button,
  },

  emptyCard: {
    padding: 22,
    borderRadius: 20,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  emptyHeart: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(201,168,76,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.section,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  emptySub: {
    marginTop: 10,
    fontSize: TYPE.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 23,
    fontFamily: FONTS.body,
  },
  emptyCta: {
    marginTop: 20,
    alignSelf: 'stretch',
    minHeight: TAP_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    backgroundColor: COLORS.accent,
    borderRadius: 12,
  },
  emptyCtaText: {
    color: '#1a1408',
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.button,
  },

  sectionEyebrow: {
    fontSize: TYPE.label,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: COLORS.textTertiary,
  },
  pastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pastRowTitle: {
    fontSize: TYPE.bodyLg,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },

  pastPlaceholder: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  pastIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pastTitle: {
    fontSize: TYPE.body,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  pastSub: {
    fontSize: TYPE.caption,
    color: COLORS.textSecondary,
    marginTop: 3,
    fontFamily: FONTS.body,
  },
  helpBlock: {
    marginHorizontal: 20,
    marginTop: 28,
  },
});
