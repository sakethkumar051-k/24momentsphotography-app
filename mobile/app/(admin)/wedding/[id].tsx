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
  EmptyState,
} from '../../../components/ui';
import {
  COLORS,
  FONTS,
  formatDate,
  formatPrice,
  WEDDING_STATUS_LABELS,
  WEDDING_EVENT_STATUS_LABELS,
} from '../../../constants';
import type { WeddingDocument, WeddingEventDocument } from '../../../types';
import { WEDDING_EVENT_LABELS } from '../../../types';
import { weddingVenue, eventStartMillis } from '../../../lib/workflow';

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
    <SafeAreaView style={styles.container}>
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
            <Text style={styles.couple}>
              {wedding.brideName} & {wedding.groomName}
            </Text>
            <View style={styles.statusChip}>
              <Text style={styles.statusChipText}>
                {WEDDING_STATUS_LABELS[wedding.status] || wedding.status}
              </Text>
            </View>
            <Text style={styles.meta}>
              {weddingDate ? formatDate(weddingDate) : 'Date not set'}
            </Text>
            <Text style={styles.meta}>{weddingVenue(wedding)}</Text>
          </View>

          <View style={styles.summaryCard}>
            <Text style={styles.sectionLabel}>QUOTATION / ADVANCE</Text>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>Quotation</Text>
              <Text style={styles.summaryVal}>
                {formatPrice(wedding.quotation?.totalAmount ?? null)} ·{' '}
                {wedding.quotation?.status ?? '—'}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>Advance</Text>
              <Text style={styles.summaryVal}>
                {formatPrice(wedding.advance?.paidAmount ?? wedding.advance?.amount ?? null)} ·{' '}
                {wedding.advance?.status ?? '—'}
              </Text>
            </View>
            <View style={[styles.summaryRow, { borderBottomWidth: 0 }]}>
              <Text style={styles.summaryKey}>Customer</Text>
              <Text style={styles.summaryVal}>{wedding.customerName}</Text>
            </View>
          </View>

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
            style={{ marginBottom: 20 }}
          />

          <Text style={styles.sectionLabel}>FUNCTIONS</Text>
          {eventsError ? (
            <Text style={styles.errorText}>
              Couldn’t load events. Pull to retry.
            </Text>
          ) : null}
          {!eventsError && events.length === 0 ? (
            <EmptyState
              title="No events yet"
              subtitle="Add events from the admin web dashboard"
              icon="calendar-outline"
            />
          ) : (
            events.map((ev) => {
              const open = expanded[ev.id] ?? false;
              const label =
                ev.customLabel ||
                WEDDING_EVENT_LABELS[ev.eventType] ||
                ev.eventType;
              const d = ev.eventDate?.toDate?.();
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
                    activeOpacity={0.85}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.eventTitle}>{label}</Text>
                      <Text style={styles.eventMeta}>
                        {d ? formatDate(d) : '—'} ·{' '}
                        {WEDDING_EVENT_STATUS_LABELS[ev.status] || ev.status}
                      </Text>
                    </View>
                    <Ionicons
                      name={open ? 'chevron-up' : 'chevron-down'}
                      size={18}
                      color={COLORS.textSecondary}
                    />
                  </TouchableOpacity>
                  {open ? (
                    <View style={styles.eventBody}>
                      <Text style={styles.sectionLabel}>ASSIGNED CREW</Text>
                      {ev.assignedTeamLeadId || ev.assignedTeamLeadName ? <Text style={[styles.meta, { marginBottom: 12 }]}>Event lead: {(ev.assignedTeamLeadId && crewNames.get(ev.assignedTeamLeadId)) || ev.assignedTeamLeadName || 'Assigned team lead'}</Text> : null}
                      {(['brideSide', 'groomSide'] as const).map(side => {
                        const team = ev[side];
                        return (
                          <View key={side} style={{ gap: 4, marginBottom: 14 }}>
                            <Text style={styles.eventTitle}>{side === 'brideSide' ? 'Bride’s crew' : 'Groom’s crew'}</Text>
                            <Text style={styles.meta}>Team lead: {(team?.teamLeadId && crewNames.get(team.teamLeadId)) || team?.teamLeadName || (team?.teamLeadId ? 'Assigned team lead' : 'Not assigned')}</Text>
                            <Text style={styles.meta}>Photographers: {team?.photographerIds?.length ? team.photographerIds.map((uid, i) => crewNames.get(uid) || team.photographerNames?.[i] || `Photographer ${i + 1}`).join(', ') : team?.photographerNames?.join(', ') || 'Not assigned'}</Text>
                            <Text style={styles.meta}>Videographers: {team?.videographerIds?.length ? team.videographerIds.map((uid, i) => crewNames.get(uid) || team.videographerNames?.[i] || `Videographer ${i + 1}`).join(', ') : team?.videographerNames?.join(', ') || 'Not assigned'}</Text>
                          </View>
                        );
                      })}
                      <ProgressStageControl
                        progress={ev.progress}
                        target={{
                          kind: 'weddingEvent',
                          weddingId: id!,
                          eventId: ev.id,
                        }}
                      />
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
                      <GoldButton
                        title="Crew chat"
                        onPress={() =>
                          router.push(
                            `/(admin)/crew-chat/${id}/${ev.id}` as never,
                          )
                        }
                        style={{ marginTop: 8 }}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 16, paddingBottom: 110 },
  hero: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 14,
    gap: 8,
  },
  couple: {
    fontSize: 22,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
  },
  statusChip: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.accentBg,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusChipText: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  meta: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  summaryCard: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 16,
  },
  sectionLabel: {
    fontSize: 11,
    letterSpacing: 1.4,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    marginBottom: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 12,
  },
  summaryKey: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  summaryVal: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  eventCard: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
    overflow: 'hidden',
  },
  eventHead: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 8,
  },
  eventTitle: {
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  eventMeta: {
    marginTop: 4,
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    textTransform: 'capitalize',
  },
  eventBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 12,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 13,
    fontFamily: FONTS.body,
    marginBottom: 10,
  },
});
