import React, { useState, useEffect, useCallback } from 'react';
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
import {
  collection,
  query,
  where,
  orderBy,
  getDocs,
  limit,
} from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { db } from '../../lib/firebase';
import { useAuth } from '../../hooks/useAuth';
import {
  COLORS,
  FONTS,
  formatDate,
  WEDDING_STATUS_LABELS,
} from '../../constants';
import type { WeddingDocument, WeddingStatus } from '../../types';
import { log } from '@/lib/log';

function daysFrom(date: Date | null): number | null {
  if (!date) return null;
  const diff = date.getTime() - Date.now();
  return Math.round(diff / 86400000);
}

function isPast(w: WeddingDocument): boolean {
  return w.status === 'delivered' || w.status === 'completed';
}

interface Stats {
  paidPct: number;
  eventsLine: string;
  deliverables: number;
}

function statsFor(w: WeddingDocument): Stats {
  const total = w.quotation?.totalAmount ?? 0;
  const paid =
    (w.advance?.status === 'paid' ? w.advance.paidAmount ?? 0 : 0) +
    /* installments are tracked separately, treat 0 here as a placeholder */ 0;
  const paidPct = total > 0 ? Math.round((paid / total) * 100) : 0;
  const eventsLine = w.advance?.status === 'paid' ? 'Active' : 'Awaiting team';
  return { paidPct, eventsLine, deliverables: 0 };
}

export default function WeddingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [weddings, setWeddings] = useState<WeddingDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchWeddings = useCallback(async () => {
    if (!user) return;
    try {
      setLoadError(null);
      const snap = await getDocs(
        query(
          collection(db, 'weddings'),
          where('customerId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(50),
        ),
      );
      setWeddings(
        snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as WeddingDocument),
        ),
      );
    } catch (err) {
      log.warn('fetch weddings failed', err);
      setLoadError('Could not load your weddings. Pull down to retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    fetchWeddings();
  }, [fetchWeddings]);

  const active = weddings.filter((w) => !isPast(w));
  const past = weddings.filter((w) => isPast(w));

  if (loading) {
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
          paddingBottom: 140,
          paddingTop: Math.max(insets.top + 6, 48),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchWeddings();
            }}
            tintColor={COLORS.accent}
          />
        }
      >
        <View style={styles.headerBlock}>
          <Text style={styles.eyebrow}>Your weddings</Text>
          <Text style={styles.serifHero}>
            Your journey,{'\n'}
            <Text style={styles.serifAccent}>archived.</Text>
          </Text>
          <Text style={styles.lede}>
            Every inquiry, quotation, and event in one place.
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
          <View style={styles.cardsBlock}>
            {active.map((w) => (
              <WeddingCard
                key={w.id}
                wedding={w}
                onPress={() =>
                  router.push(`/(customer)/wedding/${w.id}` as never)
                }
              />
            ))}
          </View>
        )}

        {past.length > 0 ? (
          <View style={[styles.cardsBlock, { marginTop: 22 }]}>
            <Text style={styles.sectionEyebrow}>Archive</Text>
            <View style={{ marginTop: 10, gap: 10 }}>
              {past.map((w) => (
                <PastWeddingRow
                  key={w.id}
                  wedding={w}
                  onPress={() =>
                    router.push(`/(customer)/wedding/${w.id}` as never)
                  }
                />
              ))}
            </View>
          </View>
        ) : active.length > 0 ? (
          <View style={[styles.cardsBlock, { marginTop: 14 }]}>
            <View style={styles.pastPlaceholder}>
              <View style={styles.pastIconWrap}>
                <Ionicons
                  name="lock-closed-outline"
                  size={14}
                  color={COLORS.textSecondary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pastTitle}>
                  Past weddings will appear here
                </Text>
                <Text style={styles.pastSub}>
                  Once delivered, your archive lives forever.
                </Text>
              </View>
            </View>
          </View>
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
          <Ionicons name="heart" size={16} color={COLORS.accent} />
        </View>
        <Text style={styles.emptyTitle}>Start your wedding journey</Text>
        <Text style={styles.emptySub}>
          Tell us your dates, we&apos;ll send a tailored quotation within 24
          hours.
        </Text>
        <View style={styles.emptyCta}>
          <Text style={styles.emptyCtaText}>Get a quotation</Text>
          <Ionicons name="arrow-forward" size={13} color="#1a1408" />
        </View>
      </TouchableOpacity>
    </View>
  );
}

function WeddingCard({
  wedding,
  onPress,
}: {
  wedding: WeddingDocument;
  onPress: () => void;
}) {
  const date = wedding.weddingDate?.toDate?.() ?? null;
  const days = daysFrom(date);
  const stats = statsFor(wedding);
  const statusLabel = WEDDING_STATUS_LABELS[wedding.status as WeddingStatus];

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={onPress}
      style={styles.card}
    >
      {/* radial accent */}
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
            {date ? formatDate(date) : 'Date TBD'}
            {days != null && days > 0 ? ` · ${days} days away` : ''}
          </Text>
        </View>
        <View style={styles.heartRound}>
          <Ionicons name="heart" size={15} color={COLORS.accent} />
        </View>
      </View>

      <View style={styles.statsRow}>
        <Stat label="Paid" value={`${stats.paidPct}%`} />
        <Stat label="Status" value={stats.eventsLine} />
        <Stat label="Files" value={String(stats.deliverables)} />
      </View>

      <View style={styles.openBtn}>
        <Text style={styles.openBtnText}>Open dashboard</Text>
        <Ionicons name="arrow-forward" size={13} color="#1a1408" />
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
          {WEDDING_STATUS_LABELS[wedding.status as WeddingStatus]}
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
    fontSize: 10,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
  },
  serifHero: {
    fontFamily: FONTS.serif,
    fontSize: 30,
    color: COLORS.textPrimary,
    letterSpacing: -0.5,
    lineHeight: 34,
    marginTop: 6,
  },
  serifAccent: {
    color: COLORS.accent,
    fontFamily: FONTS.serifItalic,
  },
  lede: {
    marginTop: 10,
    fontSize: 12.5,
    color: COLORS.textSecondary,
    lineHeight: 19,
    fontFamily: FONTS.body,
  },
  error: {
    marginHorizontal: 22,
    marginTop: 16,
    color: COLORS.error,
    fontSize: 12,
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
    fontSize: 22,
    color: COLORS.textPrimary,
    marginTop: 6,
    fontWeight: '500',
  },
  cardMeta: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 4,
    fontFamily: FONTS.body,
  },
  heartRound: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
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
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  statLabel: {
    fontSize: 9.5,
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    fontFamily: FONTS.body,
    marginTop: 2,
  },

  openBtn: {
    marginTop: 14,
    backgroundColor: COLORS.accent,
    borderRadius: 11,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  openBtnText: {
    color: '#1a1408',
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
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
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(201,168,76,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  emptySub: {
    marginTop: 8,
    fontSize: 12.5,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    fontFamily: FONTS.body,
  },
  emptyCta: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 11,
  },
  emptyCtaText: {
    color: '#1a1408',
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
  },

  sectionEyebrow: {
    fontSize: 10,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 1.4,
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
    fontSize: 13,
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
    fontSize: 12.5,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  pastSub: {
    fontSize: 10.5,
    color: COLORS.textSecondary,
    marginTop: 2,
    fontFamily: FONTS.body,
  },
});
