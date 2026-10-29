import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Platform,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  collection,
  query,
  where,
  getDocs,
  limit,
} from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { db } from '../../lib/firebase';
import { StaggerFadeIn } from '../../components/auth/AuthEntrance';
import { useAuth } from '../../hooks/useAuth';
import { StatusBadge, LoadingSkeleton, EmptyState, GoldButton, OutlineButton, ServiceTypeIcon } from '../../components/ui';
import { COLORS, FONTS, SERVICE_TYPE_LABELS, formatDate, formatTime } from '../../constants';
import type {
  BookingDocument,
  WorkAssignmentDocument,
  WorkAssignmentStatus,
} from '../../types';
import {
  WEDDING_EVENT_FULL_LABELS,
  WEDDING_EVENT_ICONS,
  WEDDING_EVENT_STATUS_LABELS,
} from '../../constants';
import { log } from '@/lib/log';
import { serviceTypeLabel } from '../../lib/serviceTypeLabel';
import { fetchAssignedEvents, type AssignedEvent } from '../../lib/crew-events';
import { crewWorkCapabilities } from '../../lib/crew-capabilities';
import CrewAttendance from '../../components/CrewAttendance';
import { crewEventList, eventStartMillis } from '../../lib/workflow';

const EDIT_QUEUE_STATUSES: WorkAssignmentStatus[] = [
  'pending',
  'in_progress',
  'blocked',
];

const EDIT_STATUS_LABEL: Record<WorkAssignmentStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  done: 'Done',
  blocked: 'Blocked',
};

const EDIT_STATUS_COLOR: Record<WorkAssignmentStatus, string> = {
  pending: '#8A8A9A',
  in_progress: '#F59E0B',
  done: '#10B981',
  blocked: '#EF4444',
};

async function fetchEditorQueue(uid: string): Promise<{
  active: WorkAssignmentDocument[];
  recentDone: WorkAssignmentDocument[];
}> {
  let active: WorkAssignmentDocument[] = [];
  try {
    const activeSnap = await getDocs(
      query(
        collection(db, 'workAssignments'),
        where('assigneeUid', '==', uid),
        where('status', 'in', EDIT_QUEUE_STATUSES),
        limit(50),
      ),
    );
    active = activeSnap.docs.map(
      (d) => ({ id: d.id, ...d.data() } as WorkAssignmentDocument),
    );
  } catch (err) {
    log.warn('editor active queue query failed, falling back', err);
    const snap = await getDocs(
      query(
        collection(db, 'workAssignments'),
        where('assigneeUid', '==', uid),
        limit(80),
      ),
    );
    active = snap.docs
      .map((d) => ({ id: d.id, ...d.data() } as WorkAssignmentDocument))
      .filter((a) => EDIT_QUEUE_STATUSES.includes(a.status));
  }
  active.sort((a, b) => {
    const aT = a.workDate?.toDate?.()?.getTime() ?? 0;
    const bT = b.workDate?.toDate?.()?.getTime() ?? 0;
    return aT - bT;
  });

  let recentDone: WorkAssignmentDocument[] = [];
  try {
    const doneSnap = await getDocs(
      query(
        collection(db, 'workAssignments'),
        where('assigneeUid', '==', uid),
        where('status', '==', 'done'),
        limit(8),
      ),
    );
    recentDone = doneSnap.docs.map(
      (d) => ({ id: d.id, ...d.data() } as WorkAssignmentDocument),
    );
    recentDone.sort((a, b) => {
      const aT =
        a.completedAt?.toDate?.()?.getTime() ??
        a.updatedAt?.toDate?.()?.getTime() ??
        0;
      const bT =
        b.completedAt?.toDate?.()?.getTime() ??
        b.updatedAt?.toDate?.()?.getTime() ??
        0;
      return bT - aT;
    });
    recentDone = recentDone.slice(0, 5);
  } catch (err) {
    log.warn('editor recent done query failed', err);
  }

  return { active, recentDone };
}

function ActiveJobTimer({ startTime }: { startTime: Date }) {
  const [elapsed, setElapsed] = useState('');

  useEffect(() => {
    const update = () => {
      const ms = Date.now() - startTime.getTime();
      const m = Math.floor(ms / 60000);
      const h = Math.floor(m / 60);
      setElapsed(`${h}h ${m % 60}m`);
    };
    update();
    const interval = setInterval(update, 60000);
    return () => clearInterval(interval);
  }, [startTime]);

  return <Text style={styles.timerText}>Job active: {elapsed}</Text>;
}

export default function PhotographerJobsScreen() {
  const { userDoc } = useAuth();
  const router = useRouter();
  const { edits: canEdit, shoots: canShoot } = crewWorkCapabilities(userDoc?.role, userDoc?.capabilities);
  const editorOnly = canEdit && !canShoot;

  const {
    data: editQueue,
    isLoading: editLoading,
    isError: editError,
    isRefetching: editRefetching,
    refetch: refetchEdit,
  } = useQuery({
    queryKey: ['editor-edit-queue', userDoc?.uid],
    queryFn: () => fetchEditorQueue(userDoc!.uid),
    enabled: !!userDoc?.uid && canEdit,
  });

  const {
    data: bookings,
    isLoading,
    isError: bookingsError,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ['photographer-jobs', userDoc?.uid],
    queryFn: async () => {
      if (!userDoc?.uid) return [];
      const q = query(
        collection(db, 'bookings'),
        where('assignedPhotographerId', '==', userDoc.uid),
        where('status', 'in', ['pending', 'confirmed', 'in_progress']),
        limit(100),
      );
      const snap = await getDocs(q);
      const docs = snap.docs.map(
        (d) => ({ id: d.id, ...d.data() } as BookingDocument),
      );
      docs.sort((a, b) => {
        const aTime = a.eventDate?.toDate?.()?.getTime() ?? 0;
        const bTime = b.eventDate?.toDate?.()?.getTime() ?? 0;
        return aTime - bTime;
      });
      return docs;
    },
    enabled: !!userDoc?.uid && canShoot,
  });

  const { data: weddingEvents, isLoading: weddingLoading, isError: weddingError, refetch: refetchWedding } = useQuery({
    queryKey: ['assigned-wedding-events', userDoc?.uid],
    queryFn: () => fetchAssignedEvents(userDoc!.uid),
    enabled: !!userDoc?.uid && canShoot,
  });

  const upcomingWeddingEvents = crewEventList(weddingEvents ?? [], 'active');

  useFocusEffect(useCallback(() => {
    if (!userDoc?.uid) return;
    if (canEdit) void refetchEdit();
    if (canShoot) { void refetch(); void refetchWedding(); }
  }, [userDoc?.uid, canEdit, canShoot, refetchEdit, refetch, refetchWedding]));

  const activeJob = bookings?.find(b => b.status === 'in_progress');

  const pulseScale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!canShoot) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseScale, {
          toValue: 1.3,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(pulseScale, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseScale, canShoot]);

  const todayStr = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  if (editorOnly) {
    if (editError) return <SafeAreaView style={styles.container}><CrewAttendance /><View style={styles.header}><Text style={styles.headerTitle}>Edit queue</Text></View><View style={styles.card}><Text style={styles.cardTitle}>Could not load your edits</Text><Text style={styles.detailText}>Check your connection and try again.</Text><OutlineButton title="Try again" onPress={() => void refetchEdit()} /></View></SafeAreaView>;
    if (editLoading) {
      return (
        <SafeAreaView style={styles.container}><CrewAttendance />
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Edit queue</Text>
            <Text style={styles.headerSubtitle}>Today is {todayStr}</Text>
          </View>
          <View style={{ paddingHorizontal: 20 }}>
            {[1, 2, 3].map((k) => (
              <View key={k} style={{ marginBottom: 12 }}>
                <LoadingSkeleton width="100%" height={100} borderRadius={16} />
              </View>
            ))}
          </View>
        </SafeAreaView>
      );
    }

    const active = editQueue?.active ?? [];
    const recentDone = editQueue?.recentDone ?? [];

    return (
      <SafeAreaView style={styles.container}><CrewAttendance />
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Edit queue</Text>
          <Text style={styles.headerSubtitle}>Today is {todayStr}</Text>
        </View>

        <FlatList
          data={active}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={editRefetching}
              onRefresh={() => refetchEdit()}
              tintColor={COLORS.accent}
            />
          }
          renderItem={({ item, index }) => {
            const workDate = item.workDate?.toDate?.() ?? null;
            return (
              <StaggerFadeIn delay={index * 70} duration={400} offsetY={14}>
                <TouchableOpacity
                  style={styles.card}
                  activeOpacity={0.85}
                  onPress={() => router.push('/(photographer)/assignments')}
                >
                  <View style={styles.cardHeader}>
                    <Text style={[styles.cardTitle, { flex: 1 }]} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <View
                      style={{
                        backgroundColor: `${EDIT_STATUS_COLOR[item.status]}22`,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 6,
                      }}
                    >
                      <Text
                        style={{
                          color: EDIT_STATUS_COLOR[item.status],
                          fontSize: 10,
                          letterSpacing: 0.5,
                          fontFamily: FONTS.bodySemiBold,
                        }}
                      >
                        {EDIT_STATUS_LABEL[item.status]}
                      </Text>
                    </View>
                  </View>
                  {item.parentLabel ? (
                    <Text style={styles.editParent} numberOfLines={1}>
                      {item.parentLabel}
                    </Text>
                  ) : null}
                  <View style={[styles.detailRow, { marginTop: 8 }]}>
                    <Ionicons name="calendar" size={14} color="#8A8A9A" />
                    <Text style={styles.detailText}>
                      {workDate ? formatDate(workDate) : 'No date set'}
                    </Text>
                  </View>
                </TouchableOpacity>
              </StaggerFadeIn>
            );
          }}
          ListEmptyComponent={
            <View style={{ marginTop: 48 }}>
              <EmptyState
                title="Queue is clear"
                subtitle="New edit assignments from the studio will show up here"
                icon="color-wand-outline"
              />
            </View>
          }
          ListFooterComponent={
            recentDone.length > 0 ? (
              <View style={{ marginTop: 20 }}>
                <Text style={styles.sectionLabel}>COMPLETED RECENTLY</Text>
                {recentDone.map((item) => {
                  const workDate = item.workDate?.toDate?.() ?? null;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.card, styles.recentCard]}
                      activeOpacity={0.85}
                      onPress={() => router.push('/(photographer)/assignments')}
                    >
                      <View style={styles.cardHeader}>
                        <Text
                          style={[styles.cardTitle, { flex: 1, fontSize: 15 }]}
                          numberOfLines={1}
                        >
                          {item.title}
                        </Text>
                        <Ionicons name="checkmark-circle" size={16} color="#10B981" />
                      </View>
                      {workDate ? (
                        <Text style={styles.editParent}>{formatDate(workDate)}</Text>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null
          }
        />
      </SafeAreaView>
    );
  }

  if (isLoading || weddingLoading) {
    return (
      <SafeAreaView style={styles.container}><CrewAttendance />
        <View style={styles.header}>
          <Text style={styles.headerTitle}>My Jobs</Text>
          <Text style={styles.headerSubtitle}>Today is {todayStr}</Text>
        </View>
        <View style={{ paddingHorizontal: 20 }}>
          {[1, 2, 3].map((k) => (
             <View key={k} style={{ marginBottom: 12 }}>
               <LoadingSkeleton width="100%" height={160} borderRadius={16} />
             </View>
          ))}
        </View>
      </SafeAreaView>
    );
  }

  const renderActiveBanner = () => {
    if (!activeJob) return null;
    return (
      <View style={styles.activeBanner}>
        <View style={styles.bannerHeader}>
          <View style={styles.bannerStatusRow}>
            <View style={styles.pulseWrapper}>
              <Animated.View
                style={[styles.pulseDot, { transform: [{ scale: pulseScale }] }]}
              />
            </View>
            <Text style={styles.bannerStatusText}>Job in Progress</Text>
          </View>
          <TouchableOpacity onPress={() => router.push(`/(photographer)/job/${activeJob.id}`)}>
            <Text style={styles.bannerLinkText}>View Job →</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.bannerDetails}>{activeJob.customerName} • {activeJob.eventLocation}</Text>
      </View>
    );
  };

  const renderWeddingEventCard = (
    ev: AssignedEvent,
    index: number,
  ) => {
    const eventDate = ev.eventDate?.toDate?.();
    const startsAt = eventDate && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(ev.startTime || '') ? new Date(eventStartMillis(eventDate, ev.startTime)) : null;
    const iconName =
      (WEDDING_EVENT_ICONS[ev.eventType] as keyof typeof Ionicons.glyphMap) ||
      'calendar-outline';
    const isActive = ev.status === 'in_progress';
    return (
      <StaggerFadeIn
        key={`wed-${ev.weddingId}-${ev.id}`}
        delay={index * 80}
        duration={420}
        offsetY={16}
      >
        <TouchableOpacity
          style={[
            styles.card,
            { borderColor: 'rgba(201,168,76,0.35)' },
          ]}
          activeOpacity={0.85}
          onPress={() =>
            router.push(
              `/(photographer)/wedding-event/${ev.weddingId}/${ev.id}`,
            )
          }
        >
          <View style={styles.cardHeader}>
            <View style={styles.cardTitleRow}>
              <View
                style={[
                  styles.serviceTypeIconWrap,
                  { backgroundColor: 'rgba(201,168,76,0.12)' },
                ]}
              >
                <Ionicons
                  name={iconName}
                  size={20}
                  color={COLORS.accent}
                />
              </View>
              <Text style={styles.cardTitle}>
                {ev.customLabel || WEDDING_EVENT_FULL_LABELS[ev.eventType] || 'Wedding event'}
              </Text>
            </View>
            <View
              style={{
                backgroundColor: 'rgba(201,168,76,0.15)',
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 6,
              }}
            >
              <Text
                style={{
                  color: COLORS.accent,
                  fontSize: 10,
                  letterSpacing: 0.5,
                }}
              >
                {WEDDING_EVENT_STATUS_LABELS[ev.status]}
              </Text>
            </View>
          </View>

          <View style={styles.cardBody}>
            <Text style={styles.cardTitle}>{ev.couple}</Text>
            <View style={styles.detailRow}>
              <Ionicons name="heart" size={14} color={COLORS.accent} />
              <Text style={styles.detailText}>
                {ev.mySide === 'bride' ? 'Bride side' : 'Groom side'} ·{' '}
                {ev.myRole === 'team_lead'
                  ? 'Team Lead'
                  : ev.myRole === 'videographer'
                    ? 'Videographer'
                    : 'Photographer'}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Ionicons name="calendar" size={14} color="#8A8A9A" />
              <Text style={styles.detailText}>
                {eventDate ? `${formatDate(eventDate)}${startsAt ? ` at ${formatTime(startsAt)}` : ' · Time not set'}` : 'Date not set'}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Ionicons name="location" size={14} color="#8A8A9A" />
              <Text style={styles.detailText} numberOfLines={1}>
                {ev.location}
              </Text>
            </View>
          </View>

          {isActive && (
            <View style={[styles.liveActionRow, { marginTop: 10 }]}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: '#10B981',
                  }}
                />
                <Text
                  style={{
                    color: '#10B981',
                    fontSize: 11,
                    letterSpacing: 0.5,
                  }}
                >
                  ACTIVE
                </Text>
              </View>
            </View>
          )}
        </TouchableOpacity>
      </StaggerFadeIn>
    );
  };

  const renderCard = ({ item, index }: { item: BookingDocument; index: number }) => {
    const eventDate = item.eventDate?.toDate?.() ?? new Date();
    const isStarted = item.status === 'in_progress';

    return (
      <StaggerFadeIn delay={index * 80} duration={420} offsetY={16}>
        <TouchableOpacity
          style={styles.card}
          onPress={() => router.push(`/(photographer)/job/${item.id}`)}
          activeOpacity={0.8}
        >
          <View style={styles.cardHeader}>
            <View style={styles.cardTitleRow}>
              <View style={styles.serviceTypeIconWrap}>
                <ServiceTypeIcon type={item.serviceType} size={22} />
              </View>
              <Text style={styles.cardTitle}>{serviceTypeLabel(item.serviceType)}</Text>
            </View>
            <StatusBadge status={item.status} size="sm" />
          </View>
          
          <View style={styles.cardBody}>
            <View style={styles.detailRow}>
              <Ionicons name="person" size={14} color="#8A8A9A" />
              <Text style={styles.detailText}>{item.customerName}</Text>
            </View>
            <View style={styles.detailRow}>
              <Ionicons name="calendar" size={14} color="#8A8A9A" />
              <Text style={styles.detailText}>
                {formatDate(eventDate)} at {formatTime(eventDate)}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Ionicons name="location" size={14} color="#8A8A9A" />
              <Text style={styles.detailText} numberOfLines={1}>{item.eventLocation}</Text>
            </View>
          </View>

          {item.status === 'confirmed' && (
            <GoldButton 
              title="Start Job" 
              onPress={() => router.push(`/(photographer)/job/${item.id}`)} 
              style={{ height: 44, marginTop: 12 }} 
            />
          )}

          {isStarted && (
            <View style={styles.liveActionRow}>
              <View style={styles.timerWrapper}>
                <ActiveJobTimer startTime={item.updatedAt?.toDate?.() || new Date()} />
              </View>
              <OutlineButton
                title="Complete Job"
                onPress={() => router.push(`/(photographer)/job/${item.id}`)}
                style={styles.completeJobBtn}
                textStyle={{ color: '#10B981' }}
                iconColor="#10B981"
              />
            </View>
          )}

        </TouchableOpacity>
      </StaggerFadeIn>
    );
  };

  return (
    <SafeAreaView style={styles.container}><CrewAttendance />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>My Jobs</Text>
        <Text style={styles.headerSubtitle}>Today is {todayStr}</Text>
      </View>

      <FlatList
        data={bookings}
        keyExtractor={(item) => item.id}
        renderItem={renderCard}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            {renderActiveBanner()}
            {canEdit && <View style={{ marginBottom: 20 }}>
              <Text style={styles.sectionLabel}>EDIT QUEUE</Text>
              {editLoading ? <LoadingSkeleton width="100%" height={80} borderRadius={16} /> : editError ? <View style={styles.card}>
                <Text style={styles.cardTitle}>Could not load your edits</Text>
                <OutlineButton title="Retry edit queue" onPress={() => void refetchEdit()} />
              </View> : <>
                {(editQueue?.active ?? []).map(item => <TouchableOpacity key={`edit-${item.id}`} style={styles.card} activeOpacity={0.85} onPress={() => router.push('/(photographer)/assignments')} accessibilityRole="button" accessibilityLabel={`Open edit assignment ${item.title}`}>
                  <View style={styles.cardHeader}><Text style={[styles.cardTitle, { flex: 1 }]} numberOfLines={2}>{item.title}</Text><Text style={{ color: EDIT_STATUS_COLOR[item.status], fontSize: 12 }}>{EDIT_STATUS_LABEL[item.status]}</Text></View>
                  {!!item.parentLabel && <Text style={styles.editParent}>{item.parentLabel}</Text>}
                  <Text style={styles.detailText}>{item.workDate?.toDate?.() ? formatDate(item.workDate.toDate()) : 'No date set'}</Text>
                </TouchableOpacity>)}
                {!editQueue?.active.length && <Text style={styles.detailText}>Your edit queue is clear.</Text>}
                {!!editQueue?.recentDone.length && <TouchableOpacity onPress={() => router.push('/(photographer)/assignments?view=completed')} style={{ paddingVertical: 12 }} accessibilityRole="button"><Text style={styles.bannerLinkText}>Completed edits ({editQueue.recentDone.length}) →</Text></TouchableOpacity>}
              </>}
            </View>}
            {(bookingsError || weddingError) && <View style={styles.card}><Text style={styles.cardTitle}>Could not load all jobs</Text><Text style={styles.detailText}>Check your connection and try again.</Text><OutlineButton title="Try again" onPress={() => { void refetch(); void refetchWedding(); }} /></View>}
            {upcomingWeddingEvents.length > 0 && (
              <View style={{ marginBottom: 4 }}>
                <Text
                  style={{
                    color: COLORS.textSecondary,
                    fontSize: 11,
                    letterSpacing: 1.5,
                    marginBottom: 8,
                    fontFamily: FONTS.bodySemiBold,
                  }}
                >
                  WEDDING EVENTS
                </Text>
                {upcomingWeddingEvents.map((ev, i) =>
                  renderWeddingEventCard(ev, i),
                )}
                {bookings && bookings.length > 0 && (
                  <Text
                    style={{
                      color: COLORS.textSecondary,
                      fontSize: 11,
                      letterSpacing: 1.5,
                      marginTop: 8,
                      marginBottom: 8,
                      fontFamily: FONTS.bodySemiBold,
                    }}
                  >
                    BOOKINGS
                  </Text>
                )}
              </View>
            )}
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefetching || (canEdit && editRefetching)}
            onRefresh={() => {
              refetch();
              refetchWedding();
              if (canEdit) void refetchEdit();
            }}
            tintColor={COLORS.accent}
          />
        }
        ListEmptyComponent={
          upcomingWeddingEvents.length === 0 ? (
            <View style={{ marginTop: 60 }}>
              <EmptyState
                title="No active jobs"
                subtitle="Jobs assigned by the studio will appear here"
                icon="briefcase-outline"
              />
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 40 : 20,
    paddingBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: FONTS.heading,
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
    marginTop: 4,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 110,
  },
  activeBanner: {
    backgroundColor: 'rgba(201,168,76,0.15)',
    borderWidth: 1,
    borderColor: '#B8960C',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
  },
  bannerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  bannerStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pulseWrapper: {
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#B8960C',
  },
  bannerStatusText: {
    fontFamily: FONTS.headingMedium,
    fontSize: 14,
    color: '#B8960C',
  },
  bannerLinkText: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 13,
    color: '#B8960C',
  },
  bannerDetails: {
    fontFamily: FONTS.body,
    fontSize: 14,
    color: '#FFFFFF',
  },
  card: {
    backgroundColor: '#12121A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2A2A3A',
    padding: 16,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  serviceTypeIconWrap: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: '#FFFFFF',
  },
  cardBody: {
    gap: 6,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detailText: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: '#FFFFFF',
  },
  liveActionRow: {
    marginTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#2A2A3A',
    paddingTop: 16,
  },
  timerWrapper: {
    marginBottom: 12,
  },
  timerText: {
    fontFamily: FONTS.headingMedium,
    fontSize: 14,
    color: '#F59E0B',
  },
  completeJobBtn: {
    height: 44,
    borderColor: '#10B981',
  },
  sectionLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
    letterSpacing: 1.5,
    marginBottom: 8,
    fontFamily: FONTS.bodySemiBold,
  },
  editParent: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
    marginTop: 2,
  },
  recentCard: {
    opacity: 0.85,
    paddingVertical: 14,
  },
});
