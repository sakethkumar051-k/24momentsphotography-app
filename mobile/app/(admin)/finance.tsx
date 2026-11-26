import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../lib/firebase';
import {
  AGING_KEYS,
  AGING_LABELS,
  agingTotals,
  buildArLedger,
  groupInstallments,
  inRange,
  methodMix,
  toDate,
  upcomingDues,
  type LooseInstallment,
  type LooseJob,
  type LoosePayment,
} from '../../lib/finance-analytics';
import { ScreenHeader, EmptyState, LoadingSkeleton } from '../../components/ui';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, formatPrice } from '../../constants';
import { log } from '@/lib/log';

function asJob(
  id: string,
  kind: 'booking' | 'wedding',
  data: Record<string, unknown>,
): LooseJob {
  return { id, kind, ...(data as Omit<LooseJob, 'id' | 'kind'>) };
}

export default function AdminFinanceScreen() {
  const router = useRouter();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const startMs = monthStart.getTime();
  const endMs = now.getTime() + 86_400_000;

  const { data, error, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ['admin-mobile-finance'],
    queryFn: async () => {
      try {
        const [bookingSnap, weddingSnap, instSnap, paySnap] =
          await Promise.all([
            getDocs(query(collection(db, 'bookings'), limit(800))),
            getDocs(query(collection(db, 'weddings'), limit(800))),
            getDocs(query(collection(db, 'installments'), limit(2000))),
            getDocs(query(collection(db, 'payments'), limit(2000))),
          ]);
        return {
          bookings: bookingSnap.docs.map((d) =>
            asJob(d.id, 'booking', d.data() as Record<string, unknown>),
          ),
          weddings: weddingSnap.docs.map((d) =>
            asJob(d.id, 'wedding', d.data() as Record<string, unknown>),
          ),
          installments: instSnap.docs.map(
            (d) => ({ id: d.id, ...d.data() }) as LooseInstallment,
          ),
          payments: paySnap.docs.map(
            (d) => ({ id: d.id, ...d.data() }) as LoosePayment,
          ),
        };
      } catch (err) {
        log.warn('admin finance snapshot', err);
        throw err;
      }
    },
  });

  const arRows = useMemo(() => {
    if (!data) return [];
    return buildArLedger(
      [...data.bookings, ...data.weddings],
      groupInstallments(data.installments),
    );
  }, [data]);

  const aging = useMemo(() => agingTotals(arRows), [arRows]);
  const outstanding = arRows.reduce((s, r) => s + r.outstandingPaise, 0);
  const overdue = arRows
    .filter((r) => r.daysOverdue > 0)
    .reduce((s, r) => s + r.outstandingPaise, 0);

  const collectedThisMonth = useMemo(() => {
    if (!data) return 0;
    let total = 0;
    for (const job of [...data.bookings, ...data.weddings]) {
      if (job.advance?.status === 'paid') {
        const when = toDate(job.advance.paidAt);
        if (inRange(when, startMs, endMs)) {
          total += job.advance.paidAmount ?? job.advance.amount ?? 0;
        }
      }
    }
    for (const inst of data.installments) {
      if (inst.status !== 'paid') continue;
      if (inRange(toDate(inst.paidAt), startMs, endMs)) {
        total += inst.amount ?? 0;
      }
    }
    for (const p of data.payments) {
      if (p.status !== 'paid' || p.source === 'offline') continue;
      const target = p.target ?? '';
      if (
        target === 'advance' ||
        target === 'installment' ||
        target.includes('advance') ||
        target.includes('installment')
      ) {
        continue;
      }
      if (inRange(toDate(p.paidAt) ?? toDate(p.createdAt), startMs, endMs)) {
        total += p.amount ?? 0;
      }
    }
    return total;
  }, [data, startMs, endMs]);

  const methods = useMemo(() => {
    const pays = (data?.payments ?? []).filter(
      (p) =>
        p.status === 'paid' &&
        inRange(toDate(p.paidAt) ?? toDate(p.createdAt), startMs, endMs),
    );
    return methodMix(pays);
  }, [data?.payments, startMs, endMs]);

  const dues = useMemo(
    () => upcomingDues(data?.installments ?? [], now, 30),
    [data?.installments],
  );

  const agingMax = Math.max(1, ...AGING_KEYS.map((k) => aging[k]));

  // Never present a failed or unfinished financial read as a zero balance.
  if (isLoading || error) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <ScreenHeader title="Finance" onBack={() => router.back()} />
        <ScrollView contentContainerStyle={styles.scroll}>
          {isLoading ? (
            <View style={{ gap: 12 }}>
              {[1, 2, 3].map(key => <LoadingSkeleton key={key} width="100%" height={100} borderRadius={RADIUS.lg} />)}
            </View>
          ) : (
            <EmptyState title="Couldn't load finance" subtitle="Your balances are unavailable. Try again to load them." icon="alert-circle-outline" actionLabel="Try again" onAction={() => void refetch()} />
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScreenHeader title="Finance" onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching && !isLoading}
            onRefresh={() => void refetch()}
            tintColor={COLORS.accent}
          />
        }
      >
        <Text style={styles.lead} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          This month’s collections, open balances and dues. Full charts live on
          the studio web dashboard.
        </Text>

        <View style={styles.kpiGrid}>
          <Kpi
            label="Collected this month"
            value={formatPrice(collectedThisMonth)}
            icon="cash-outline"
          />
          <Kpi
            label="Outstanding"
            value={formatPrice(outstanding)}
            icon="wallet-outline"
          />
          <Kpi
            label="Overdue"
            value={formatPrice(overdue)}
            icon="alert-circle-outline"
          />
          <Kpi
            label="Due in 30 days"
            value={formatPrice(
              dues.reduce((s, d) => s + (d.amountPaise ?? 0), 0),
            )}
            icon="calendar-outline"
          />
        </View>

        <Text style={styles.section} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Receivables by age
        </Text>
        <View style={[styles.card, styles.cardPadded]}>
          {AGING_KEYS.map((k, i) => (
            <View
              key={k}
              style={[styles.agingRow, i === AGING_KEYS.length - 1 && { marginBottom: 0 }]}
              accessible
              accessibilityLabel={`${AGING_LABELS[k]}: ${formatPrice(aging[k])}`}
            >
              <View style={styles.agingHead}>
                <Text style={styles.agingLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{AGING_LABELS[k]}</Text>
                <Text style={styles.agingAmt} maxFontSizeMultiplier={MAX_FONT_SCALE}>{formatPrice(aging[k])}</Text>
              </View>
              <View style={styles.barTrack}>
                <View
                  style={[
                    styles.barFill,
                    { width: `${Math.round((aging[k] / agingMax) * 100)}%` },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>

        {methods.length > 0 ? (
          <>
            <Text style={styles.section} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              How money arrived
            </Text>
            <View style={styles.card}>
              {methods.map((m, i) => (
                <Row
                  key={m.name}
                  label={m.name}
                  value={formatPrice(m.paise)}
                  first={i === 0}
                />
              ))}
            </View>
          </>
        ) : null}

        <Text style={styles.section} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Largest open balances
        </Text>
        {arRows.slice(0, 8).length === 0 ? (
          <Text style={styles.empty} maxFontSizeMultiplier={MAX_FONT_SCALE}>Nothing outstanding.</Text>
        ) : (
          <View style={styles.card}>
            {arRows.slice(0, 8).map((r, i) => (
              <MoneyRow
                key={`${r.kind}-${r.id}`}
                first={i === 0}
                title={r.name}
                meta={`${sentence(r.kind)} · ${r.daysOverdue > 0 ? `${r.daysOverdue}d overdue` : 'current'}`}
                amount={formatPrice(r.outstandingPaise)}
                warn={r.daysOverdue > 0}
              />
            ))}
          </View>
        )}

        <Text style={styles.section} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Dues in 30 days
        </Text>
        {dues.length === 0 ? (
          <Text style={styles.empty} maxFontSizeMultiplier={MAX_FONT_SCALE}>No upcoming installments.</Text>
        ) : (
          <View style={styles.card}>
            {dues.slice(0, 8).map((d, i) => (
              <MoneyRow
                key={d.id}
                first={i === 0}
                title={`${sentence(d.parentKind)} · ${d.parentId.slice(0, 8)}`}
                meta={`${d.dueDate.toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                })}${d.overdue ? ' · overdue' : ''}`}
                amount={formatPrice(d.amountPaise)}
                warn={d.overdue}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function sentence(value: string | null | undefined): string {
  const text = String(value ?? '').replace(/_/g, ' ');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

function Kpi({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <View style={styles.kpi} accessible accessibilityLabel={`${label}: ${value}`}>
      <Ionicons name={icon} size={18} color={COLORS.textSecondary} />
      <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={MAX_FONT_SCALE}>{value}</Text>
      <Text style={styles.kpiLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
    </View>
  );
}

function Row({
  label,
  value,
  first,
}: {
  label: string;
  value: string;
  first?: boolean;
}) {
  return (
    <View style={[styles.row, !first && styles.rowBorder]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.rowLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
      <Text style={styles.rowValue} maxFontSizeMultiplier={MAX_FONT_SCALE}>{value}</Text>
    </View>
  );
}

function MoneyRow({
  title,
  meta,
  amount,
  warn,
  first,
}: {
  title: string;
  meta: string;
  amount: string;
  warn?: boolean;
  first?: boolean;
}) {
  return (
    <View style={[styles.row, !first && styles.rowBorder]} accessible accessibilityLabel={`${title}, ${meta}, ${amount}`}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.jobName} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>{title}</Text>
        <Text style={[styles.jobMeta, warn && { color: COLORS.error }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{meta}</Text>
      </View>
      <Text style={styles.jobAmt} maxFontSizeMultiplier={MAX_FONT_SCALE}>{amount}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingHorizontal: 20, paddingBottom: 120 },
  lead: {
    fontFamily: FONTS.body,
    fontSize: 15,
    color: COLORS.textSecondary,
    lineHeight: 22,
    marginBottom: 20,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpi: {
    width: '47%',
    flexGrow: 1,
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    padding: 16,
    gap: 6,
  },
  kpiValue: {
    fontFamily: FONTS.heading,
    fontSize: 22,
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
    marginTop: 4,
  },
  kpiLabel: {
    fontFamily: FONTS.body,
    fontSize: 13.5,
    color: COLORS.textSecondary,
  },
  section: {
    marginTop: 28,
    marginBottom: 12,
    fontFamily: FONTS.headingMedium,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  agingRow: { marginBottom: 16 },
  agingHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  agingLabel: {
    fontFamily: FONTS.body,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  agingAmt: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  barTrack: {
    height: 6,
    borderRadius: 99,
    backgroundColor: COLORS.bgElevated,
    overflow: 'hidden',
  },
  barFill: {
    height: 6,
    backgroundColor: COLORS.accent,
    borderRadius: 99,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 18,
  },
  cardPadded: { paddingVertical: 18 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingVertical: 14,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  rowLabel: {
    fontFamily: FONTS.body,
    fontSize: 13.5,
    color: COLORS.textSecondary,
  },
  rowValue: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  jobName: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15.5,
    color: COLORS.textPrimary,
  },
  jobMeta: {
    fontFamily: FONTS.body,
    fontSize: 13.5,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  jobAmt: {
    fontFamily: FONTS.headingMedium,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  empty: {
    fontFamily: FONTS.body,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
});
