import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import {
  collection,
  onSnapshot,
  query,
  where,
  getDocs,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { callFn } from '../../lib/callFn';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../lib/firebase';
import { useAuth } from '../../hooks/useAuth';
import { COLORS, FONTS, formatDate } from '../../constants';
import { Card, ScreenHeader, GoldButton, OutlineButton } from '../../components/ui';
import type {
  WorkAssignmentDocument,
  WorkAssignmentStatus,
  StorageRecordDocument,
} from '../../types';
import { log } from '@/lib/log';
import { assignmentNextStep, groupAssignments, parseWorkHours } from '../../lib/workflow';
import { crewWorkCapabilities } from '../../lib/crew-capabilities';

const STATUS_LABEL: Record<WorkAssignmentStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  done: 'Done',
  blocked: 'Blocked',
};

const STATUS_COLOR: Record<WorkAssignmentStatus, string> = {
  pending: '#8A8A9A',
  in_progress: '#F59E0B',
  done: '#10B981',
  blocked: '#EF4444',
};

export default function AssignmentsScreen() {
  const { user, userDoc } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ view?: string }>();
  const [assignments, setAssignments] = useState<WorkAssignmentDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [view, setView] = useState<'active' | 'completed'>(params.view === 'completed' ? 'completed' : 'active');
  useEffect(() => { setView(params.view === 'completed' ? 'completed' : 'active'); }, [params.view]);
  const busyIds = useRef(new Set<string>());
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [logTarget, setLogTarget] = useState<WorkAssignmentDocument | null>(
    null,
  );
  const [blockTarget, setBlockTarget] = useState<WorkAssignmentDocument | null>(null);

  useEffect(() => {
    if (!user) { setAssignments([]); setLoading(false); return; }
    setLoading(true);
    setLoadError(false);
    const q = query(
      collection(db, 'workAssignments'),
      where('assigneeUid', '==', user.uid),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAssignments(
          snap.docs.map(
            (d) => ({ id: d.id, ...d.data() } as WorkAssignmentDocument),
          ),
        );
        setLoadError(false);
        setLoading(false);
      },
      (err) => {
        log.warn('assignments listener', err);
        setLoadError(true);
        setLoading(false);
      },
    );
    return () => unsub();
  }, [user?.uid, retry]);

  async function setStatus(
    a: WorkAssignmentDocument,
    status: WorkAssignmentStatus,
    blockedReason?: string,
  ): Promise<boolean> {
    if (busyIds.current.has(a.id)) return false;
    busyIds.current.add(a.id);
    setPendingIds(new Set(busyIds.current));
    try {
      await callFn('setWorkAssignmentStatus', {
        assignmentId: a.id,
        status,
        ...(status === 'blocked' && blockedReason ? { blockedReason } : {}),
      });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update';
      Alert.alert('Error', msg);
      return false;
    } finally {
      busyIds.current.delete(a.id);
      setPendingIds(new Set(busyIds.current));
    }
  }

  // Editors can't read booking/event documents; only shooting crew get a link.
  const canOpenParent = crewWorkCapabilities(userDoc?.role, userDoc?.capabilities).shoots;
  const groups = React.useMemo(() => groupAssignments(assignments, view), [assignments, view]);
  const activeCount = assignments.filter(a => a.status !== 'done').length;

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="My Tasks" subtitle="Your next steps, day by day" />
      <View style={styles.tabs}>
        {(['active', 'completed'] as const).map(tab => (
          <TouchableOpacity key={tab} accessibilityRole="tab" accessibilityState={{ selected: view === tab }} onPress={() => setView(tab)} style={[styles.filter, view === tab && styles.filterSelected]}>
            <Text style={styles.filterText}>{loading || loadError ? (tab === 'active' ? 'Active' : 'Completed') : (tab === 'active' ? `Active (${activeCount})` : `Completed (${assignments.length - activeCount})`)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {loadError ? (
        <View style={styles.center}>
          <Text style={styles.emptyTitle}>Tasks couldn’t load</Text>
          <Text style={styles.emptyBody}>Check your connection and try again. Your assignments have not changed.</Text>
          <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} style={{ marginTop: 16 }} />
        </View>
      ) : loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.accent} size="large" />
        </View>
      ) : groups.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="checkmark-done" size={36} color={COLORS.accent} />
          <Text style={styles.emptyTitle}>{view === 'completed' ? 'No completed work yet' : 'You’re all clear'}</Text>
          <Text style={styles.emptyBody}>
            {view === 'completed' ? 'Finished assignments stay here for reference and work logs.' : 'New assignments will appear here as soon as the studio schedules them.'}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {groups.map(([day, items]) => (
            <View key={day} style={styles.daySection}>
              <Text style={styles.dayHeader}>
                {day === 'Undated'
                  ? 'Undated'
                  : formatDate(new Date(`${day}T12:00:00`))}
              </Text>
              {items.map((a) => (
                <Card key={a.id} style={styles.card}>
                  <View style={styles.cardHead}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>{a.title}</Text>
                      <Text style={styles.cardParent}>{a.parentType === 'weddingEvent' ? 'Wedding event' : 'Booking'} · {a.parentLabel || 'Studio assignment'}</Text>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor: `${STATUS_COLOR[a.status]}22`,
                          borderColor: `${STATUS_COLOR[a.status]}55`,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          { color: STATUS_COLOR[a.status] },
                        ]}
                      >
                        {STATUS_LABEL[a.status]}
                      </Text>
                    </View>
                  </View>
                  {a.description ? (
                    <Text style={styles.cardDesc}>{a.description}</Text>
                  ) : null}
                  <Text style={styles.nextStep}>{assignmentNextStep(a.status)}</Text>
                  {a.blockedReason ? <Text style={styles.cardDesc}>Blocker: {a.blockedReason}</Text> : null}
                  {pendingIds.has(a.id) ? <Text accessibilityLiveRegion="polite" style={styles.nextStep}>Updating status…</Text> : null}
                  <DiskInfo parentId={a.parentId} />
                  <View style={styles.actionsRow}>
                    {a.status !== 'in_progress' && a.status !== 'done' && (
                      <ActionBtn
                        icon="play"
                        label={a.status === 'blocked' ? 'Resume' : 'Start'}
                        disabled={pendingIds.has(a.id)}
                        onPress={() => setStatus(a, 'in_progress')}
                      />
                    )}
                    {a.status !== 'done' && (
                      <ActionBtn
                        icon="checkmark"
                        label="Done"
                        disabled={pendingIds.has(a.id)}
                        primary
                        onPress={() =>
                          Alert.alert(
                            'Mark this task done?',
                            'The studio will be told it’s finished. Log your hours too if you haven’t yet.',
                            [
                              { text: 'Cancel', style: 'cancel' },
                              { text: 'Mark done', onPress: () => { void setStatus(a, 'done'); } },
                            ],
                          )
                        }
                      />
                    )}
                    {a.status !== 'blocked' && a.status !== 'done' && (
                      <ActionBtn
                        icon="alert-circle"
                        label="Blocked"
                        disabled={pendingIds.has(a.id)}
                        onPress={() => setBlockTarget(a)}
                      />
                    )}
                    {a.status === 'done' && (
                      <Text style={styles.completedHint}>
                        ✓ Completed
                        {a.completedAt?.toDate
                          ? ` ${formatDate(a.completedAt.toDate())}`
                          : ''}
                      </Text>
                    )}
                    <ActionBtn
                      icon="document-text-outline"
                      label="Log work"
                      onPress={() => setLogTarget(a)}
                    />
                    {canOpenParent && a.parentType === 'booking' && a.bookingId ? (
                      <ActionBtn
                        icon="open-outline"
                        label="Open job"
                        onPress={() => router.push(`/(photographer)/job/${a.bookingId}` as never)}
                      />
                    ) : null}
                    {canOpenParent && a.parentType === 'weddingEvent' && a.weddingId && a.weddingEventId ? (
                      <ActionBtn
                        icon="open-outline"
                        label="Open event"
                        onPress={() => router.push(`/(photographer)/wedding-event/${a.weddingId}/${a.weddingEventId}` as never)}
                      />
                    ) : null}
                    {a.parentType === 'weddingEvent' &&
                    a.weddingId &&
                    a.weddingEventId ? (
                      <ActionBtn
                        icon="chatbubbles-outline"
                        label="Crew chat"
                        onPress={() =>
                          router.push(
                            `/(photographer)/wedding-event/${a.weddingId}/${a.weddingEventId}/chat` as never,
                          )
                        }
                      />
                    ) : null}
                  </View>
                </Card>
              ))}
            </View>
          ))}
        </ScrollView>
      )}

      <BlockedReasonModal
        assignment={blockTarget}
        onClose={() => setBlockTarget(null)}
        onSubmit={async (reason) => {
          if (!blockTarget) return;
          if (await setStatus(blockTarget, 'blocked', reason)) setBlockTarget(null);
        }}
      />

      <WorkLogModal
        assignment={logTarget}
        userUid={user?.uid ?? null}
        userRole={userDoc?.role ?? null}
        onClose={() => setLogTarget(null)}
      />
    </SafeAreaView>
  );
}

function BlockedReasonModal({
  assignment,
  onClose,
  onSubmit,
}: {
  assignment: WorkAssignmentDocument | null;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (assignment) setReason('');
  }, [assignment]);

  if (!assignment) return null;

  async function submit() {
    if (submitting) return;
    if (!reason.trim()) {
      Alert.alert('Add a reason', 'Tell the studio what is blocking this task.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit(reason.trim());
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => { if (!submitting) onClose(); }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={logStyles.backdrop}
      >
        <View style={logStyles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) }}>
            <View style={logStyles.head}>
              <Text style={logStyles.title}>What’s blocking this?</Text>
              <TouchableOpacity accessibilityLabel="Close" disabled={submitting} onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>
            <Text style={logStyles.parent}>{assignment.title}</Text>
            <Text style={logStyles.parentSub}>The studio sees this reason. You can resume the task later.</Text>
            <Text style={logStyles.label}>REASON</Text>
            <TextInput
              accessibilityLabel="Blocked reason"
              style={[logStyles.input, logStyles.textarea]}
              placeholder="e.g. Waiting for the raw files from the shoot"
              placeholderTextColor={COLORS.textTertiary}
              value={reason}
              onChangeText={setReason}
              maxLength={500}
              multiline
              textAlignVertical="top"
              editable={!submitting}
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <OutlineButton title="Cancel" disabled={submitting} onPress={onClose} style={{ flex: 1 }} />
              <GoldButton title="Mark blocked" onPress={submit} loading={submitting} style={{ flex: 1 }} />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function WorkLogModal({
  assignment,
  userUid,
  userRole,
  onClose,
}: {
  assignment: WorkAssignmentDocument | null;
  userUid: string | null;
  userRole: string | null;
  onClose: () => void;
}) {
  const [hours, setHours] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (assignment) {
      setHours('');
      setNotes('');
    }
  }, [assignment]);

  if (!assignment) return null;

  async function submit() {
    if (!userUid || !assignment || submittingRef.current) return;
    const h = parseWorkHours(hours);
    if (h === null) {
      Alert.alert('Hours required', 'Enter hours between 0.5 and 24.');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const isPhotographer =
        userRole === 'photographer' || userRole === 'videographer';
      const data: Record<string, unknown> = {
        submittedByUid: userUid,
        submittedByRole: userRole ?? 'editor',
        kind: userRole ?? 'editor',
        assignmentId: assignment.id,
        parentType: assignment.parentType,
        parentId: assignment.parentId,
        hoursWorked: h,
        notes: notes.trim(),
        submittedAt: serverTimestamp(),
      };
      if (assignment.bookingId) data.bookingId = assignment.bookingId;
      if (assignment.weddingId) data.weddingId = assignment.weddingId;
      if (assignment.weddingEventId)
        data.weddingEventId = assignment.weddingEventId;
      // Photographers keep `photographerId` so the legacy GPS-log flow + admin
      // queries on that field continue to find their entries.
      if (isPhotographer) data.photographerId = userUid;

      await addDoc(collection(db, 'workLogs'), data);
      Alert.alert('Logged', 'Your work log has been recorded.');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not log work';
      Alert.alert('Error', msg);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => { if (!submittingRef.current) onClose(); }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={logStyles.backdrop}
      >
        <View style={logStyles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) }}>
          <View style={logStyles.head}>
            <Text style={logStyles.title}>Log work</Text>
            <TouchableOpacity accessibilityLabel="Close work log" disabled={submitting} onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={logStyles.parent}>{assignment.title}</Text>
          <Text style={logStyles.parentSub}>{assignment.parentLabel}</Text>

          <Text style={logStyles.label}>HOURS WORKED</Text>
          <TextInput
            style={logStyles.input}
            keyboardType="numeric"
            placeholder="e.g. 4.5"
            placeholderTextColor={COLORS.textTertiary}
            value={hours}
            onChangeText={setHours}
          />

          <Text style={logStyles.label}>NOTES</Text>
          <TextInput
            style={[logStyles.input, logStyles.textarea]}
            placeholder="What did you complete? Anything blocked?"
            placeholderTextColor={COLORS.textTertiary}
            value={notes}
            onChangeText={setNotes}
            multiline
            textAlignVertical="top"
          />

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <OutlineButton
              title="Cancel"
              disabled={submitting}
              onPress={onClose}
              style={{ flex: 1 }}
            />
            <GoldButton
              title="Submit"
              onPress={submit}
              loading={submitting}
              style={{ flex: 1 }}
            />
          </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const logStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.bgCard,
    paddingTop: 18,
    paddingHorizontal: 20,
    maxHeight: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  parent: {
    marginTop: 4,
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  parentSub: {
    marginTop: 2,
    marginBottom: 16,
    fontSize: 11,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  label: {
    marginTop: 10,
    marginBottom: 6,
    fontSize: 10,
    letterSpacing: 1.4,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
  },
  input: {
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 14,
  },
  textarea: {
    minHeight: 80,
  },
});

function DiskInfo({ parentId }: { parentId: string }) {
  const [records, setRecords] = useState<StorageRecordDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    setLoading(true);
    setError(false);
    setRecords([]);
    let cancelled = false;
    (async () => {
      try {
        const data = await callFn<{ records: StorageRecordDocument[] }>('getStorageRecords', { parentId });
        if (cancelled) return;
        setRecords(data.records);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [parentId, retry]);

  if (error) return <View style={diskStyles.wrap}><Text style={diskStyles.muted}>Could not load disk information.</Text><OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} /></View>;
  if (loading) return <View style={diskStyles.wrap}><ActivityIndicator color={COLORS.accent} /></View>;
  if (records.length === 0) return null;
  return (
    <View style={diskStyles.wrap}>
      <Text style={diskStyles.label}>HARD DISKS</Text>
      {records.map((r) => (
        <View key={r.id} style={diskStyles.row}>
          <Ionicons
            name="server-outline"
            size={14}
            color={COLORS.accent}
          />
          <View style={{ flex: 1 }}>
            <Text style={diskStyles.disk}>
              {r.diskName}{' '}
              {r.driveNumber ? (
                <Text style={diskStyles.muted}>#{r.driveNumber}</Text>
              ) : null}
            </Text>
            {r.physicalLocation ? (
              <Text style={diskStyles.muted}>{r.physicalLocation}</Text>
            ) : null}
            {r.folderPath ? (
              <Text style={diskStyles.path} numberOfLines={2}>
                {r.folderPath}
              </Text>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}

function ActionBtn({
  icon,
  label,
  primary,
  disabled,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={[styles.actionBtn, primary && styles.actionBtnPrimary, disabled && { opacity: 0.45 }]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Ionicons
        name={icon}
        size={14}
        color={primary ? '#0A0A0F' : COLORS.accent}
      />
      <Text
        style={[
          styles.actionBtnText,
          primary && styles.actionBtnTextPrimary,
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  tabs: { flexDirection: 'row', paddingHorizontal: 18, gap: 8, paddingBottom: 8 },
  filter: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', padding: 8, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border },
  filterSelected: { borderColor: COLORS.accent, backgroundColor: COLORS.accentBg },
  filterText: { fontFamily: FONTS.bodyMedium, color: COLORS.textPrimary, textAlign: 'center' },
  nextStep: { marginTop: 10, fontFamily: FONTS.body, fontSize: 12, lineHeight: 18, color: COLORS.accent },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
    paddingVertical: 60,
  },
  emptyTitle: {
    marginTop: 14,
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  emptyBody: {
    marginTop: 6,
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  scroll: { padding: 18, paddingBottom: 120 },
  daySection: { marginBottom: 18 },
  dayHeader: {
    fontSize: 11,
    letterSpacing: 1.4,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
    marginBottom: 8,
  },
  card: {
    padding: 14,
    marginBottom: 10,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  cardTitle: {
    fontSize: 14,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  cardParent: {
    marginTop: 2,
    fontSize: 11,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  cardDesc: {
    marginTop: 8,
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    lineHeight: 18,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 10,
    letterSpacing: 0.5,
    fontFamily: FONTS.bodySemiBold,
  },
  actionsRow: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  actionBtn: {
    minHeight: 44,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.4)',
  },
  actionBtnPrimary: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  actionBtnText: {
    flexShrink: 1,
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  actionBtnTextPrimary: { color: '#0A0A0F' },
  completedHint: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: '#10B981',
  },
});

const diskStyles = StyleSheet.create({
  wrap: {
    marginTop: 10,
    paddingTop: 10,
    paddingHorizontal: 10,
    paddingBottom: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(201,168,76,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.18)',
  },
  label: {
    fontSize: 10,
    letterSpacing: 1.2,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 4,
  },
  disk: {
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  muted: {
    fontSize: 11,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  path: {
    marginTop: 2,
    fontSize: 11,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
});
