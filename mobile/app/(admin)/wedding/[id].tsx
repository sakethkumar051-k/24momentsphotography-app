import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit,
} from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../../lib/firebase';
import ProgressStageControl from '../../../components/ProgressStageControl';
import {
  ScreenHeader,
  GoldButton,
  OutlineButton,
  EmptyState,
} from '../../../components/ui';
import {
  COLORS,
  FONTS,
  MAX_FONT_SCALE,
  RADIUS,
  formatDate,
  formatPrice,
  WEDDING_STATUS_COLORS,
  WEDDING_STATUS_LABELS,
  WEDDING_EVENT_STATUS_LABELS,
} from '../../../constants';
import type { WeddingDocument, WeddingEventDocument } from '../../../types';
import { WEDDING_EVENT_LABELS } from '../../../types';
import { weddingVenue, eventStartMillis } from '../../../lib/workflow';

function humanize(value: string | null | undefined): string {
  if (!value) return '—';
  const text = String(value).replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function DetailRow({ label, value, first }: { label: string; value: string; first?: boolean }) {
  return (
    <View style={[styles.row, !first && styles.rowDivider]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.key} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
      <Text style={styles.val} maxFontSizeMultiplier={MAX_FONT_SCALE}>{value}</Text>
    </View>
  );
}

export default function AdminWeddingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const { data: crewNames = new Map<string, string>(), refetch: refetchCrew } = useQuery({
    queryKey: ['admin-event-crew-names'],
    queryFn: async () => {
      const snap = await getDocs(query(collection(db, 'users'), where('role', 'in', ['team_lead', 'photographer', 'videographer', 'editor']), limit(500)));
      return new Map(snap.docs.map(doc => [doc.id, String(doc.data().name || 'Crew member')]));
    },
  });

  const {
    data: wedding,
    isLoading: loadingW,
    refetch: refetchW,
    isRefetching,
    error: weddingError,
  } = useQuery({
    queryKey: ['admin-wedding', id],
    queryFn: async () => {
      if (!id) return null;
      const snap = await getDoc(doc(db, 'weddings', id));
      if (!snap.exists()) return null;
      return { id: snap.id, ...snap.data() } as WeddingDocument;
    },
    enabled: !!id,
  });

  const {
    data: events = [],
    isLoading: loadingE,
    refetch: refetchE,
    error: eventsError,
  } = useQuery({
    queryKey: ['admin-wedding-events', id],
    queryFn: async () => {
      if (!id) return [];
      // Sort the complete function list locally so legacy undated functions remain visible.
      const snap = await getDocs(collection(db, 'weddings', id, 'events'));
      return snap.docs.map(d => ({ ...d.data(), id: d.id, weddingId: id } as WeddingEventDocument))
        .sort((a, b) => (eventStartMillis(a.eventDate?.toDate?.(), a.startTime) || Infinity) - (eventStartMillis(b.eventDate?.toDate?.(), b.startTime) || Infinity));
    },
    enabled: !!id,
  });

  const loading = loadingW || loadingE;
  const weddingDate = wedding?.weddingDate?.toDate?.();

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title="Wedding" onBack={() => router.back()} />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.accent} size="large" />
        </View>
      ) : weddingError || !wedding ? (
        <EmptyState
          title={weddingError ? "Couldn’t load the wedding" : "Wedding not found"}
          subtitle={weddingError ? "Try again to load the wedding." : "This wedding may have been removed"}
          actionLabel={weddingError ? "Try again" : undefined}
          onAction={() => void refetchW()}
          icon="alert-circle-outline"
        />
      ) : (
        <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                refetchW();
                refetchE();
                refetchCrew();
              }}
              tintColor={COLORS.accent}
            />
          }
        >
          <View style={styles.hero}>
            <View
              style={[
                styles.statusChip,
                { backgroundColor: `${WEDDING_STATUS_COLORS[wedding.status] || COLORS.textSecondary}24` },
              ]}
            >
              <Text
                style={[styles.statusChipText, { color: WEDDING_STATUS_COLORS[wedding.status] || COLORS.textSecondary }]}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
              >
                {WEDDING_STATUS_LABELS[wedding.status] || wedding.status}
              </Text>
            </View>
            <Text style={styles.couple} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {wedding.brideName} & {wedding.groomName}
            </Text>
            <View style={styles.metaRow}>
              <Ionicons name="calendar-outline" size={16} color={COLORS.textTertiary} />
              <Text style={styles.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {weddingDate ? formatDate(weddingDate) : 'Date not set'}
              </Text>
            </View>
            {weddingVenue(wedding) ? (
              <View style={styles.metaRow}>
                <Ionicons name="location-outline" size={16} color={COLORS.textTertiary} />
                <Text style={styles.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>{weddingVenue(wedding)}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Price and advance
          </Text>
          <View style={styles.card}>
            <DetailRow
              first
              label="Quotation"
              value={`${formatPrice(wedding.quotation?.totalAmount ?? null)} · ${humanize(wedding.quotation?.status)}`}
            />
            <DetailRow
              label="Advance"
              value={`${formatPrice(wedding.advance?.paidAmount ?? wedding.advance?.amount ?? null)} · ${humanize(wedding.advance?.status)}`}
            />
            <DetailRow label="Customer" value={wedding.customerName || '—'} />
          </View>

          <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Functions
          </Text>
          {eventsError ? (
            <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Couldn’t load events. Pull to retry.
            </Text>
          ) : null}
          {!eventsError && events.length === 0 ? (
            <View style={styles.card}>
              <EmptyState
                title="No events yet"
                subtitle="Add events from the admin web dashboard"
                icon="calendar-outline"
              />
            </View>
          ) : (
            events.map((ev) => {
              const open = expanded[ev.id] ?? false;
              const label =
                ev.customLabel ||
                WEDDING_EVENT_LABELS[ev.eventType] ||
                ev.eventType;
              const d = ev.eventDate?.toDate?.();
              const statusLabel = WEDDING_EVENT_STATUS_LABELS[ev.status] || humanize(ev.status);
              return (
                <View key={ev.id} style={styles.eventCard}>
                  <TouchableOpacity
                    style={styles.eventHead}
                    onPress={() =>
                      setExpanded((prev) => ({
                        ...prev,
                        [ev.id]: !open,
                      }))
                    }
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open }}
                    accessibilityLabel={`${label}, ${d ? formatDate(d) : 'no date'}, ${statusLabel}`}
                  >
                    <View style={styles.eventIcon}>
                      <Ionicons name="calendar-outline" size={20} color={COLORS.textPrimary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.eventTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
                      <Text style={styles.eventMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                        {d ? formatDate(d) : '—'} · {statusLabel}
                      </Text>
                    </View>
                    <Ionicons
                      name={open ? 'chevron-up' : 'chevron-down'}
                      size={18}
                      color={COLORS.textTertiary}
                    />
                  </TouchableOpacity>
                  {open ? (
                    <View style={styles.eventBody}>
                      {ev.assignedTeamLeadId || ev.assignedTeamLeadName ? (
                        <DetailRow
                          first
                          label="Event lead"
                          value={(ev.assignedTeamLeadId && crewNames.get(ev.assignedTeamLeadId)) || ev.assignedTeamLeadName || 'Assigned team lead'}
                        />
                      ) : null}
                      {(['brideSide', 'groomSide'] as const).map(side => {
                        const team = ev[side];
                        return (
                          <View key={side} style={styles.sideBlock}>
                            <Text style={styles.sideTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                              {side === 'brideSide' ? 'Bride’s crew' : 'Groom’s crew'}
                            </Text>
                            <DetailRow first label="Team lead" value={(team?.teamLeadId && crewNames.get(team.teamLeadId)) || team?.teamLeadName || (team?.teamLeadId ? 'Assigned team lead' : 'Not assigned')} />
                            <DetailRow label="Photographers" value={team?.photographerIds?.length ? team.photographerIds.map((uid, i) => crewNames.get(uid) || team.photographerNames?.[i] || `Photographer ${i + 1}`).join(', ') : team?.photographerNames?.join(', ') || 'Not assigned'} />
                            <DetailRow label="Videographers" value={team?.videographerIds?.length ? team.videographerIds.map((uid, i) => crewNames.get(uid) || team.videographerNames?.[i] || `Videographer ${i + 1}`).join(', ') : team?.videographerNames?.join(', ') || 'Not assigned'} />
                          </View>
                        );
                      })}
                      <View style={{ marginTop: 16 }}>
                        <ProgressStageControl
                          progress={ev.progress}
                          target={{
                            kind: 'weddingEvent',
                            weddingId: id!,
                            eventId: ev.id,
                          }}
                        />
                      </View>
                      <GoldButton
                        title="Create task for this function"
                        onPress={() =>
                          router.push({
                            pathname: '/(admin)/assign-work',
                            params: {
                              parentType: 'weddingEvent',
                              weddingId: id,
                              eventId: ev.id,
                              parentId: `${id}__${ev.id}`,
                            },
                          })
                        }
                        style={{ marginTop: 12 }}
                      />
                      <OutlineButton
                        title="Crew chat"
                        icon="chatbubbles-outline"
                        onPress={() =>
                          router.push(
                            `/(admin)/crew-chat/${id}/${ev.id}` as never,
                          )
                        }
                        style={{ marginTop: 10 }}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
        <View style={styles.footer}>
          <GoldButton
            title="Assign work"
            onPress={() =>
              router.push({
                pathname: '/(admin)/assign-work',
                params: {
                  parentType: 'weddingEvent',
                  weddingId: id,
                },
              })
            }
            size="lg"
          />
        </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 20, paddingBottom: 32 },
  hero: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 20,
    gap: 8,
  },
  couple: {
    fontSize: 24,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
    marginTop: 4,
  },
  statusChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.full,
  },
  statusChipText: {
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: {
    flex: 1,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginTop: 28,
    marginBottom: 12,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 52,
    paddingVertical: 14,
    gap: 12,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  key: {
    fontSize: 13.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  val: {
    flex: 1,
    textAlign: 'right',
    fontSize: 15,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  eventCard: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    marginBottom: 12,
    overflow: 'hidden',
  },
  eventHead: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    padding: 16,
    gap: 14,
  },
  eventIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventTitle: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  eventMeta: {
    marginTop: 2,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  eventBody: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    paddingTop: 4,
  },
  sideBlock: { marginTop: 16 },
  sideTitle: {
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 14,
    fontFamily: FONTS.body,
    marginBottom: 12,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: COLORS.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
});
