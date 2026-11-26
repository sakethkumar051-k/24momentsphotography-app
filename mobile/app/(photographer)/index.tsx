import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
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
import { LoadingSkeleton, EmptyState, GoldButton, OutlineButton } from '../../components/ui';
import { COLORS, FONTS, formatDate, formatTime } from '../../constants';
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
import { crewEventList, crewHomeBucket, eventStartMillis, type CrewHomeBucket } from '../../lib/workflow';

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

  return <Text style={[styles.timerText, { marginTop: 8 }]}>Running for {elapsed}</Text>;
}

type HomeItem = {
  key: string;
  kind: 'booking' | 'event' | 'task';
  title: string;
  subtitle: string;
  when: Date | null;
  sortAt: number;
  whenLabel: string;
  statusLabel: string;
  statusColor: string;
  live: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  actionLabel: string;
  primary: boolean;
  href: string;
};

const BOOKING_STATUS_TEXT: Record<string, string> = {
  pending: 'Awaiting studio',
  confirmed: 'Confirmed',
  in_progress: 'In progress',
};

function bookingItem(item: BookingDocument): HomeItem {
  const when = item.eventDate?.toDate?.() ?? null;
  const live = item.status === 'in_progress';
  return {
    key: `booking-${item.id}`,
    kind: 'booking',
    title: serviceTypeLabel(item.serviceType),
    subtitle: [item.customerName, item.eventLocation].filter(Boolean).join(' · '),
    when,
    sortAt: when?.getTime() ?? Number.MAX_SAFE_INTEGER,
    whenLabel: when ? `${formatDate(when)} at ${formatTime(when)}` : 'Date not set',
    statusLabel: BOOKING_STATUS_TEXT[item.status] ?? String(item.status).replace(/_/g, ' '),
    statusColor: live ? '#10B981' : COLORS.accent,
    live,
    icon: 'camera-outline',
    actionLabel: item.status === 'confirmed' ? 'Start job' : live ? 'Complete job' : 'View details',
    primary: item.status === 'confirmed' || live,
    href: `/(photographer)/job/${item.id}`,
  };
}

function eventItem(ev: AssignedEvent): HomeItem {
  const date = ev.eventDate?.toDate?.() ?? null;
  const timed = !!date && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(ev.startTime || '');
  const startsAt = date ? new Date(eventStartMillis(date, ev.startTime)) : null;
  const live = ev.status === 'in_progress';
  const role = ev.myRole === 'team_lead' ? 'Team Lead' : ev.myRole === 'videographer' ? 'Videographer' : 'Photographer';
  return {
    key: `event-${ev.weddingId}-${ev.id}`,
    kind: 'event',
    title: `${ev.customLabel || WEDDING_EVENT_FULL_LABELS[ev.eventType] || 'Wedding event'} · ${ev.couple}`,
    subtitle: `${ev.mySide === 'bride' ? 'Bride side' : 'Groom side'} · ${role}${ev.location ? ` · ${ev.location}` : ''}`,
    when: date,
    sortAt: startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
    whenLabel: date ? `${formatDate(date)}${timed && startsAt ? ` at ${formatTime(startsAt)}` : ' · Time not set'}` : 'Date not set',
    statusLabel: WEDDING_EVENT_STATUS_LABELS[ev.status] ?? String(ev.status),
    statusColor: live ? '#10B981' : COLORS.accent,
    live,
    icon: ((WEDDING_EVENT_ICONS[ev.eventType] as keyof typeof Ionicons.glyphMap) || 'heart-outline'),
    actionLabel: ev.status === 'team_assigned' ? 'Start event' : live ? 'Complete & log hours' : 'View details',
    primary: ev.status === 'team_assigned' || live,
    href: `/(photographer)/wedding-event/${ev.weddingId}/${ev.id}`,
  };
}

function taskItem(task: WorkAssignmentDocument): HomeItem {
  const when = task.workDate?.toDate?.() ?? null;
  const live = task.status === 'in_progress';
  return {
    key: `task-${task.id}`,
    kind: 'task',
    title: task.title,
    subtitle: task.parentLabel || 'Studio task',
    when,
    sortAt: when?.getTime() ?? Number.MAX_SAFE_INTEGER,
    whenLabel: when ? formatDate(when) : 'No date set',
    statusLabel: EDIT_STATUS_LABEL[task.status],
    statusColor: EDIT_STATUS_COLOR[task.status],
    live,
    icon: 'color-wand-outline',
    actionLabel: task.status === 'pending' ? 'Start task' : live ? 'Mark done' : task.status === 'blocked' ? 'See blocker' : 'Open task',
    primary: task.status === 'pending' || live,
    href: '/(photographer)/assignments',
  };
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

  const { data: weddingEvents, isLoading: weddingLoading, isError: weddingError, isRefetching: weddingRefetching, refetch: refetchWedding } = useQuery({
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
  const header = (
    <View style={styles.header}>
      <Text style={styles.headerTitle}>Today</Text>
      <Text style={styles.headerSubtitle}>{todayStr}</Text>
    </View>
  );

  const loading = (canShoot && (isLoading || weddingLoading)) || (canEdit && editLoading);
  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <View style={{ paddingHorizontal: 20 }}>
          {[1, 2, 3].map((k) => (
             <View key={k} style={{ marginBottom: 12 }}>
               <LoadingSkeleton width="100%" height={120} borderRadius={16} />
             </View>
          ))}
        </View>
      </SafeAreaView>
    );
  }

  const items: HomeItem[] = [
    ...(canShoot ? (bookings ?? []).map(bookingItem) : []),
    ...(canShoot ? upcomingWeddingEvents.map(eventItem) : []),
    ...(canEdit ? (editQueue?.active ?? []).map(taskItem) : []),
  ];
  const now = new Date();
  const sections: Record<CrewHomeBucket, HomeItem[]> = { today: [], upcoming: [], attention: [] };
  for (const item of items) sections[crewHomeBucket(item.when, item.live, now)].push(item);
  sections.today.sort((a, b) => (a.live === b.live ? a.sortAt - b.sortAt : a.live ? -1 : 1));
  sections.upcoming.sort((a, b) => a.sortAt - b.sortAt);
  sections.attention.sort((a, b) => b.sortAt - a.sortAt);

  const loadFailed = (canShoot && (bookingsError || weddingError)) || (canEdit && editError);
  const recentDone = editQueue?.recentDone ?? [];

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
            <Text style={styles.bannerStatusText}>Job in progress</Text>
          </View>
          <TouchableOpacity onPress={() => router.push(`/(photographer)/job/${activeJob.id}`)} accessibilityRole="button">
            <Text style={styles.bannerLinkText}>View job →</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.bannerDetails}>{activeJob.customerName} • {activeJob.eventLocation}</Text>
        {activeJob.updatedAt?.toDate?.() ? <ActiveJobTimer startTime={activeJob.updatedAt.toDate()} /> : null}
      </View>
    );
  };

  const renderItem = (item: HomeItem, index: number) => (
    <StaggerFadeIn key={item.key} delay={index * 60} duration={380} offsetY={12}>
      <TouchableOpacity
        style={[styles.card, item.kind === 'event' && { borderColor: 'rgba(201,168,76,0.35)' }]}
        activeOpacity={0.85}
        onPress={() => router.push(item.href as never)}
        accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${item.statusLabel}, ${item.whenLabel}`}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleRow}>
            <View style={styles.serviceTypeIconWrap}>
              <Ionicons name={item.icon} size={20} color={COLORS.accent} />
            </View>
            <Text style={[styles.cardTitle, { flex: 1 }]} numberOfLines={2}>{item.title}</Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: `${item.statusColor}22` }]}>
            <Text style={[styles.statusPillText, { color: item.statusColor }]}>{item.statusLabel}</Text>
          </View>
        </View>
        <View style={styles.cardBody}>
          {item.subtitle ? (
            <Text style={styles.editParent} numberOfLines={2}>{item.subtitle}</Text>
          ) : null}
          <View style={styles.detailRow}>
            <Ionicons name="calendar" size={14} color="#8A8A9A" />
            <Text style={styles.detailText}>{item.whenLabel}</Text>
          </View>
        </View>
        {item.primary ? (
          <GoldButton title={item.actionLabel} onPress={() => router.push(item.href as never)} style={{ height: 44, marginTop: 12 }} />
        ) : (
          <OutlineButton title={item.actionLabel} onPress={() => router.push(item.href as never)} style={{ height: 44, marginTop: 12 }} />
        )}
      </TouchableOpacity>
    </StaggerFadeIn>
  );

  const section = (key: CrewHomeBucket, label: string, hint: string, empty?: string) => {
    const list = sections[key];
    if (!list.length && !empty) return null;
    return (
      <View style={{ marginBottom: 12 }}>
        <Text style={[styles.sectionLabel, key === 'attention' && { color: '#F59E0B' }]}>{label}</Text>
        {hint ? <Text style={styles.sectionHint}>{hint}</Text> : null}
        {list.length ? list.map(renderItem) : <Text style={[styles.detailText, styles.sectionEmpty]}>{empty}</Text>}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {header}
      <CrewAttendance />
      <ScrollView
        contentContainerStyle={[styles.listContent, { paddingTop: 16 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={(canShoot && (isRefetching || weddingRefetching)) || (canEdit && editRefetching)}
            onRefresh={() => {
              if (canShoot) { void refetch(); void refetchWedding(); }
              if (canEdit) void refetchEdit();
            }}
            tintColor={COLORS.accent}
          />
        }
      >
        {renderActiveBanner()}
        {loadFailed ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Could not load all your work</Text>
            <Text style={styles.detailText}>Check your connection and try again.</Text>
            <OutlineButton
              title="Try again"
              onPress={() => {
                if (canShoot) { void refetch(); void refetchWedding(); }
                if (canEdit) void refetchEdit();
              }}
              style={{ marginTop: 12 }}
            />
          </View>
        ) : null}
        {section('today', 'TODAY', '', items.length ? 'Nothing scheduled for today.' : undefined)}
        {section('attention', 'NEEDS ATTENTION', 'Past dates that are still open. Finish them or tell the studio.')}
        {section('upcoming', 'UPCOMING', '')}
        {!items.length && !loadFailed ? (
          <View style={{ marginTop: 40 }}>
            <EmptyState
              title={editorOnly ? 'No tasks right now' : 'No work assigned yet'}
              subtitle={editorOnly ? 'New tasks from the studio will show up here' : 'Shoots, wedding events and tasks from the studio will appear here'}
              icon={editorOnly ? 'color-wand-outline' : 'briefcase-outline'}
            />
          </View>
        ) : null}
        {canEdit && recentDone.length > 0 ? (
          <TouchableOpacity onPress={() => router.push('/(photographer)/assignments?view=completed')} style={{ paddingVertical: 12 }} accessibilityRole="button">
            <Text style={styles.bannerLinkText}>Recently completed tasks ({recentDone.length}) →</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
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
    paddingTop: 20,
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
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, marginLeft: 8 },
  statusPillText: { fontSize: 10, letterSpacing: 0.5, fontFamily: FONTS.bodySemiBold },
  sectionHint: { fontSize: 12, fontFamily: FONTS.body, color: '#8A8A9A', marginTop: -4, marginBottom: 10 },
  sectionEmpty: { color: '#8A8A9A', marginBottom: 8 },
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
