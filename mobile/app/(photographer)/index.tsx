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
  pending: 'To do',
  in_progress: 'In progress',
  done: 'Done',
  blocked: 'Blocked',
};

const EDIT_STATUS_COLOR: Record<WorkAssignmentStatus, string> = {
  pending: COLORS.textSecondary,
  in_progress: COLORS.warning,
  done: COLORS.success,
  blocked: COLORS.error,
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

  return <Text style={styles.timerText} maxFontSizeMultiplier={1.35}>Running for {elapsed}</Text>;
}

/** "8:00 AM" — the big, glanceable time on each job card. */
function shortTime(d: Date): string {
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** "Sat, 28 Nov" — compact day under the time. */
function shortDay(d: Date): string {
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

type HomeItem = {
  key: string;
  kind: 'booking' | 'event' | 'task';
  title: string;
  /** Couple / customer / parent job. */
  person: string;
  place: string;
  /** Side or role, e.g. "Bride side · Photographer". */
  chip: string;
  when: Date | null;
  sortAt: number;
  whenLabel: string;
  timeLabel: string;
  dayLabel: string;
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
    person: item.customerName || '',
    place: item.eventLocation || '',
    chip: '',
    when,
    sortAt: when?.getTime() ?? Number.MAX_SAFE_INTEGER,
    whenLabel: when ? `${formatDate(when)} at ${formatTime(when)}` : 'Date not set',
    timeLabel: when ? shortTime(when) : 'No time',
    dayLabel: when ? shortDay(when) : 'No date',
    statusLabel: BOOKING_STATUS_TEXT[item.status] ?? String(item.status).replace(/_/g, ' '),
    statusColor: live ? COLORS.success : item.status === 'pending' ? COLORS.warning : COLORS.info,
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
  const role = ev.myRole === 'team_lead' ? 'Team lead' : ev.myRole === 'videographer' ? 'Videographer' : 'Photographer';
  return {
    key: `event-${ev.weddingId}-${ev.id}`,
    kind: 'event',
    title: ev.customLabel || WEDDING_EVENT_FULL_LABELS[ev.eventType] || 'Wedding event',
    person: ev.couple || '',
    place: ev.location || '',
    chip: `${ev.mySide === 'bride' ? 'Bride side' : 'Groom side'} · ${role}`,
    when: date,
    sortAt: startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER,
    whenLabel: date ? `${formatDate(date)}${timed && startsAt ? ` at ${formatTime(startsAt)}` : ' · Time not set'}` : 'Date not set',
    timeLabel: timed && startsAt ? shortTime(startsAt) : 'No time',
    dayLabel: date ? shortDay(date) : 'No date',
    statusLabel: WEDDING_EVENT_STATUS_LABELS[ev.status] ?? String(ev.status),
    statusColor: live ? COLORS.success : COLORS.info,
    live,
    icon: ((WEDDING_EVENT_ICONS[ev.eventType] as keyof typeof Ionicons.glyphMap) || 'heart-outline'),
    // Several crew share one function, so a live event does not mean this
    // person has started; the event screen shows their own next step.
    actionLabel: ev.status === 'team_assigned' ? 'Start event' : live ? 'Open event' : 'View details',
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
    person: task.parentLabel || 'Studio task',
    place: '',
    chip: '',
    when,
    sortAt: when?.getTime() ?? Number.MAX_SAFE_INTEGER,
    whenLabel: when ? formatDate(when) : 'No date set',
    timeLabel: 'Task',
    dayLabel: when ? shortDay(when) : 'No date',
    statusLabel: EDIT_STATUS_LABEL[task.status],
    statusColor: EDIT_STATUS_COLOR[task.status],
    live,
    icon: 'color-wand-outline',
    actionLabel: task.status === 'pending' ? 'Start task' : live ? 'Mark done' : task.status === 'blocked' ? 'See blocker' : 'Open task',
    primary: task.status === 'pending' || live,
    href: '/(photographer)/assignments',
  };
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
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

  const todayStr = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const header = (summary?: string) => (
    <View style={styles.header}>
      <Text style={styles.headerDate} maxFontSizeMultiplier={1.35}>{todayStr}</Text>
      <Text style={styles.headerTitle} accessibilityRole="header" maxFontSizeMultiplier={1.35}>Today</Text>
      {summary ? <Text style={styles.headerSubtitle} maxFontSizeMultiplier={1.35}>{summary}</Text> : null}
    </View>
  );

  const loading = (canShoot && (isLoading || weddingLoading)) || (canEdit && editLoading);
  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        {header()}
        <View style={{ paddingHorizontal: 20 }}>
          {[1, 2, 3].map((k) => (
             <View key={k} style={{ marginBottom: 12 }}>
               <LoadingSkeleton width="100%" height={132} borderRadius={20} />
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

  // One glanceable line: "2 shoots today · 1 task".
  const todayShoots = sections.today.filter((i) => i.kind !== 'task').length;
  const todayTasks = sections.today.filter((i) => i.kind === 'task').length;
  const summaryParts: string[] = [];
  if (canShoot) summaryParts.push(todayShoots ? `${plural(todayShoots, 'shoot', 'shoots')} today` : 'No shoots today');
  if (canEdit) summaryParts.push(todayTasks ? plural(todayTasks, 'task', 'tasks') : 'no tasks due');
  if (sections.attention.length) summaryParts.push(`${sections.attention.length} need attention`);
  const summary = summaryParts.join(' · ');

  const renderActiveBanner = () => {
    if (!activeJob) return null;
    return (
      <TouchableOpacity
        style={styles.activeBanner}
        activeOpacity={0.85}
        onPress={() => router.push(`/(photographer)/job/${activeJob.id}`)}
        accessibilityRole="button"
        accessibilityLabel="Job in progress. Open job"
      >
        <View style={styles.bannerStatusRow}>
          <View style={styles.pulseWrapper}>
            <Animated.View
              style={[styles.pulseDot, { transform: [{ scale: pulseScale }] }]}
            />
          </View>
          <Text style={styles.bannerStatusText} maxFontSizeMultiplier={1.35}>Job in progress</Text>
          <View style={{ flex: 1 }} />
          <Text style={styles.bannerLinkText} maxFontSizeMultiplier={1.35}>Open</Text>
          <Ionicons name="chevron-forward" size={16} color={COLORS.accent} />
        </View>
        <Text style={styles.bannerDetails} numberOfLines={2} maxFontSizeMultiplier={1.35}>
          {[activeJob.customerName, activeJob.eventLocation].filter(Boolean).join(' · ')}
        </Text>
        {activeJob.updatedAt?.toDate?.() ? <ActiveJobTimer startTime={activeJob.updatedAt.toDate()} /> : null}
      </TouchableOpacity>
    );
  };

  const renderItem = (item: HomeItem, index: number, bucket: CrewHomeBucket) => {
    const day = bucket === 'today' ? 'Today' : item.dayLabel;
    return (
      <StaggerFadeIn key={item.key} delay={index * 50} duration={320} offsetY={10}>
        <TouchableOpacity
          style={[styles.card, item.live && styles.cardLive]}
          activeOpacity={0.85}
          onPress={() => router.push(item.href as never)}
          accessibilityRole="button"
          accessibilityLabel={[item.title, item.person, item.statusLabel, item.whenLabel].filter(Boolean).join(', ')}
        >
          <View style={styles.cardRow}>
            <View style={styles.timeCol}>
              <Text style={styles.timeText} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{item.timeLabel}</Text>
              <Text style={styles.dayText} numberOfLines={2} maxFontSizeMultiplier={1.2}>{day}</Text>
            </View>
            <View style={styles.cardMain}>
              <Text style={styles.cardTitle} numberOfLines={2} maxFontSizeMultiplier={1.35}>{item.title}</Text>
              {item.person ? (
                <Text style={styles.cardPerson} numberOfLines={1} maxFontSizeMultiplier={1.35}>{item.person}</Text>
              ) : null}
              {item.place ? (
                <View style={styles.placeRow}>
                  <Ionicons name="location-outline" size={14} color={COLORS.textSecondary} />
                  <Text style={styles.placeText} numberOfLines={1} maxFontSizeMultiplier={1.35}>{item.place}</Text>
                </View>
              ) : null}
              <View style={styles.chipRow}>
                <View style={[styles.statusChip, { backgroundColor: `${item.statusColor}24` }]}>
                  {item.live ? <View style={[styles.liveDot, { backgroundColor: item.statusColor }]} /> : null}
                  <Text style={[styles.statusChipText, { color: item.statusColor }]} maxFontSizeMultiplier={1.2}>{item.statusLabel}</Text>
                </View>
                {item.chip ? (
                  <View style={styles.roleChip}>
                    <Ionicons name={item.icon} size={12} color={COLORS.textSecondary} />
                    <Text style={styles.roleChipText} numberOfLines={1} maxFontSizeMultiplier={1.2}>{item.chip}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
          {item.primary ? (
            <GoldButton title={item.actionLabel} onPress={() => router.push(item.href as never)} style={styles.cardButton} />
          ) : (
            <OutlineButton title={item.actionLabel} onPress={() => router.push(item.href as never)} style={styles.cardButton} />
          )}
        </TouchableOpacity>
      </StaggerFadeIn>
    );
  };

  const section = (key: CrewHomeBucket, label: string, hint: string, empty?: string) => {
    const list = sections[key];
    if (!list.length && !empty) return null;
    return (
      <View style={styles.section}>
        <View style={styles.sectionTitleRow}>
          {key === 'attention' ? <Ionicons name="alert-circle" size={18} color={COLORS.warning} /> : null}
          <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={1.35}>{label}</Text>
          {list.length ? <Text style={styles.sectionCount} maxFontSizeMultiplier={1.35}>{list.length}</Text> : null}
        </View>
        {hint ? <Text style={styles.sectionHint} maxFontSizeMultiplier={1.35}>{hint}</Text> : null}
        {list.length ? list.map((item, i) => renderItem(item, i, key)) : (
          <View style={styles.emptyRow}>
            <Ionicons name="sunny-outline" size={18} color={COLORS.textSecondary} />
            <Text style={styles.emptyRowText} maxFontSizeMultiplier={1.35}>{empty}</Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.listContent}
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
        {header(summary)}
        <CrewAttendance />
        <View style={styles.body}>
          {renderActiveBanner()}
          {loadFailed ? (
            <View style={styles.errorCard}>
              <Text style={styles.cardTitle} maxFontSizeMultiplier={1.35}>Could not load all your work</Text>
              <Text style={styles.placeText} maxFontSizeMultiplier={1.35}>Check your connection and try again.</Text>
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
          {section('today', 'Today', '', items.length ? 'Nothing scheduled for today.' : undefined)}
          {section('attention', 'Needs attention', 'Past dates that are still open. Finish them or tell the studio.')}
          {section('upcoming', 'Upcoming', '')}
          {!items.length && !loadFailed ? (
            <View style={{ marginTop: 32 }}>
              <EmptyState
                title={editorOnly ? 'No tasks right now' : 'No work assigned yet'}
                subtitle={editorOnly ? 'New tasks from the studio will show up here' : 'Shoots, wedding events and tasks from the studio will appear here'}
                icon={editorOnly ? 'color-wand-outline' : 'briefcase-outline'}
              />
            </View>
          ) : null}
          {canEdit && recentDone.length > 0 ? (
            <TouchableOpacity
              onPress={() => router.push('/(photographer)/assignments?view=completed')}
              style={styles.linkRow}
              accessibilityRole="button"
            >
              <Ionicons name="checkmark-done-outline" size={18} color={COLORS.textSecondary} />
              <Text style={styles.linkRowText} maxFontSizeMultiplier={1.35}>Recently completed tasks ({recentDone.length})</Text>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
            </TouchableOpacity>
          ) : null}
        </View>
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
    paddingTop: 12,
    paddingBottom: 14,
  },
  headerDate: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
  },
  headerTitle: {
    fontSize: 30,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
    marginTop: 2,
  },
  headerSubtitle: {
    fontSize: 15.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  listContent: {
    paddingBottom: 120,
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  // The one highlighted "current" card may use the soft gold tint.
  activeBanner: {
    backgroundColor: COLORS.accentBg,
    borderRadius: 20,
    padding: 18,
    marginBottom: 24,
    gap: 6,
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
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.accent,
  },
  bannerStatusText: {
    fontFamily: FONTS.headingMedium,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  bannerLinkText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 14,
    color: COLORS.accent,
  },
  bannerDetails: {
    fontFamily: FONTS.body,
    fontSize: 15,
    color: COLORS.textSecondary,
  },
  timerText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  section: {
    marginBottom: 28,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  sectionCount: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textTertiary,
  },
  sectionHint: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginTop: -6,
    marginBottom: 12,
    lineHeight: 20,
  },
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
    minHeight: 56,
  },
  emptyRowText: {
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 18,
    marginBottom: 12,
  },
  cardLive: {
    borderColor: COLORS.borderAccent,
  },
  errorCard: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 18,
    marginBottom: 24,
    gap: 4,
  },
  cardRow: {
    flexDirection: 'row',
    gap: 14,
  },
  timeCol: {
    width: 78,
    paddingRight: 12,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: COLORS.border,
  },
  timeText: {
    fontSize: 18,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  dayText: {
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  cardMain: {
    flex: 1,
    gap: 3,
  },
  cardTitle: {
    fontSize: 17,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  cardPerson: {
    fontSize: 15,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  placeText: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusChipText: {
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
  },
  roleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.bgElevated,
    maxWidth: '100%',
  },
  roleChipText: {
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  cardButton: {
    marginTop: 16,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    paddingHorizontal: 18,
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  linkRowText: {
    flex: 1,
    fontSize: 15.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
});
