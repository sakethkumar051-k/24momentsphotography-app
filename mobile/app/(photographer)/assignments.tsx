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
import { COLORS, FONTS, MAX_FONT_SCALE, formatDate } from '../../constants';
import { Card, GoldButton, OutlineButton } from '../../components/ui';
import type {
  WorkAssignmentDocument,
  WorkAssignmentStatus,
  StorageRecordDocument,
} from '../../types';
import { log } from '@/lib/log';
import { assignmentNextStep, groupAssignments, parseWorkHours } from '../../lib/workflow';
import { crewWorkCapabilities } from '../../lib/crew-capabilities';

const STATUS_LABEL: Record<WorkAssignmentStatus, string> = {
  pending: 'To do',
  in_progress: 'In progress',
  done: 'Done',
  blocked: 'Blocked',
};

/** Tonal status chips: coloured text on a ~12% tint of the same colour. */
function statusTone(status: WorkAssignmentStatus): { fg: string; bg: string } {
  switch (status) {
    case 'in_progress': return { fg: COLORS.warning, bg: COLORS.warningBg };
    case 'done': return { fg: COLORS.success, bg: COLORS.successBg };
    case 'blocked': return { fg: COLORS.error, bg: COLORS.errorBg };
    default: return { fg: COLORS.textSecondary, bg: COLORS.bgElevated };
  }
}

function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Friendly group title: "Today", "Tomorrow", or the formatted date. */
function dayTitle(day: string): string {
  if (day === 'Undated') return 'No date set';
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (day === localDayKey(now)) return 'Today';
  if (day === localDayKey(tomorrow)) return 'Tomorrow';
  return formatDate(new Date(`${day}T12:00:00`));
}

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

  function confirmDone(a: WorkAssignmentDocument) {
    Alert.alert(
      'Mark this task done?',
      'The studio will be told it’s finished. Log your hours too if you haven’t yet.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Mark done', onPress: () => { void setStatus(a, 'done'); } },
      ],
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.screenTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Tasks</Text>
        <Text style={styles.screenSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Your next steps, day by day</Text>
      </View>
      <View style={styles.segment} accessibilityRole="tablist">
        {(['active', 'completed'] as const).map(tab => {
          const selected = view === tab;
          const label = loading || loadError
            ? (tab === 'active' ? 'Active' : 'Completed')
            : (tab === 'active' ? `Active (${activeCount})` : `Completed (${assignments.length - activeCount})`);
          return (
            <TouchableOpacity
              key={tab}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              onPress={() => setView(tab)}
              style={[styles.segmentItem, selected && styles.segmentItemSelected]}
              activeOpacity={0.85}
            >
              <Text style={[styles.segmentText, selected && styles.segmentTextSelected]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {loadError ? (
        <View style={styles.center}>
          <View style={styles.emptyIcon}>
            <Ionicons name="cloud-offline-outline" size={26} color={COLORS.textSecondary} />
          </View>
          <Text style={styles.emptyTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Tasks couldn’t load</Text>
          <Text style={styles.emptyBody} maxFontSizeMultiplier={MAX_FONT_SCALE}>Check your connection and try again. Your assignments have not changed.</Text>
          <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} style={{ marginTop: 20, alignSelf: 'stretch' }} />
        </View>
      ) : loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.accent} size="large" />
        </View>
      ) : groups.length === 0 ? (
        <View style={styles.center}>
          <View style={styles.emptyIcon}>
            <Ionicons name="checkmark-done" size={26} color={COLORS.textPrimary} />
          </View>
          <Text style={styles.emptyTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{view === 'completed' ? 'No completed work yet' : 'You’re all clear'}</Text>
          <Text style={styles.emptyBody} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {view === 'completed' ? 'Finished assignments stay here for reference and work logs.' : 'New assignments will appear here as soon as the studio schedules them.'}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {groups.map(([day, items]) => (
            <View key={day} style={styles.daySection}>
              <Text style={styles.dayHeader} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {dayTitle(day)}
              </Text>
              {items.map((a) => {
                const tone = statusTone(a.status);
                const busy = pendingIds.has(a.id);
                const workDate = a.workDate?.toDate?.();
                const dueLine = a.status === 'done'
                  ? `Completed${a.completedAt?.toDate ? ` ${formatDate(a.completedAt.toDate())}` : ''}`
                  : workDate && Number.isFinite(workDate.getTime())
                    ? `Scheduled for ${formatDate(workDate)}`
                    : 'No date set yet';
                return (
                  <Card key={a.id} style={styles.card}>
                    <View style={styles.cardHead}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{a.title}</Text>
                        <Text style={styles.cardParent} maxFontSizeMultiplier={MAX_FONT_SCALE}>{a.parentType === 'weddingEvent' ? 'Wedding event' : 'Booking'} · {a.parentLabel || 'Studio assignment'}</Text>
                      </View>
                      <View style={[styles.statusPill, { backgroundColor: tone.bg }]}>
                        <Text style={[styles.statusPillText, { color: tone.fg }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                          {STATUS_LABEL[a.status]}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.dueRow}>
                      <Ionicons
                        name={a.status === 'done' ? 'checkmark-circle-outline' : 'calendar-outline'}
                        size={16}
                        color={a.status === 'done' ? COLORS.success : COLORS.textSecondary}
                      />
                      <Text style={styles.dueText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{dueLine}</Text>
                    </View>
                    {a.description ? (
                      <Text style={styles.cardDesc} maxFontSizeMultiplier={MAX_FONT_SCALE}>{a.description}</Text>
                    ) : null}
                    {a.blockedReason ? (
                      <View style={styles.blocker}>
                        <Ionicons name="alert-circle-outline" size={16} color={COLORS.error} />
                        <Text style={styles.blockerText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Blocker: {a.blockedReason}</Text>
                      </View>
                    ) : null}
                    <Text style={styles.nextStep} maxFontSizeMultiplier={MAX_FONT_SCALE}>{assignmentNextStep(a.status)}</Text>
                    {busy ? <Text accessibilityLiveRegion="polite" style={styles.nextStep} maxFontSizeMultiplier={MAX_FONT_SCALE}>Updating status…</Text> : null}
                    <DiskInfo parentId={a.parentId} />

                    {a.status === 'pending' || a.status === 'blocked' ? (
                      <GoldButton
                        title={a.status === 'blocked' ? 'Resume task' : 'Start task'}
                        icon="play"
                        disabled={busy}
                        onPress={() => setStatus(a, 'in_progress')}
                        style={styles.primaryBtn}
                      />
                    ) : a.status === 'in_progress' ? (
                      <GoldButton
                        title="Mark done"
                        icon="checkmark"
                        disabled={busy}
                        onPress={() => confirmDone(a)}
                        style={styles.primaryBtn}
                      />
                    ) : null}

                    <View style={styles.actionsRow}>
                      {a.status === 'pending' || a.status === 'blocked' ? (
                        <ActionBtn
                          icon="checkmark"
                          label="Mark done"
                          disabled={busy}
                          onPress={() => confirmDone(a)}
                        />
                      ) : null}
                      {a.status !== 'blocked' && a.status !== 'done' && (
                        <ActionBtn
                          icon="alert-circle-outline"
                          label="Flag blocker"
                          disabled={busy}
                          onPress={() => setBlockTarget(a)}
                        />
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
                );
              })}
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
              <Text style={logStyles.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>What’s blocking this?</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" disabled={submitting} onPress={onClose} style={logStyles.close}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </TouchableOpacity>
            </View>
            <Text style={logStyles.parent} maxFontSizeMultiplier={MAX_FONT_SCALE}>{assignment.title}</Text>
            <Text style={logStyles.parentSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>The studio sees this reason. You can resume the task later.</Text>
            <Text style={logStyles.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>Reason</Text>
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
            <Text style={logStyles.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Log work</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close work log" disabled={submitting} onPress={onClose} style={logStyles.close}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </TouchableOpacity>
          </View>

          <Text style={logStyles.parent} maxFontSizeMultiplier={MAX_FONT_SCALE}>{assignment.title}</Text>
          <Text style={logStyles.parentSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>{assignment.parentLabel}</Text>

          <Text style={logStyles.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>Hours worked</Text>
          <TextInput
            accessibilityLabel="Hours worked"
            style={logStyles.input}
            keyboardType="numeric"
            placeholder="e.g. 4.5"
            placeholderTextColor={COLORS.textTertiary}
            value={hours}
            onChangeText={setHours}
          />

          <Text style={logStyles.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>Notes</Text>
          <TextInput
            accessibilityLabel="Notes"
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
    backgroundColor: COLORS.bgOverlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.bgCard,
    paddingTop: 20,
    paddingHorizontal: 20,
    maxHeight: '90%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  close: {
    width: 48,
    height: 48,
    marginRight: -8,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 21,
    fontFamily: FONTS.heading,
    letterSpacing: -0.3,
    color: COLORS.textPrimary,
  },
  parent: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  parentSub: {
    marginTop: 4,
    marginBottom: 12,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  label: {
    marginTop: 14,
    marginBottom: 8,
    fontSize: 14,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
  },
  input: {
    minHeight: 52,
    backgroundColor: COLORS.bgElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 16,
  },
  textarea: {
    minHeight: 104,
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

  if (error) {
    return (
      <View style={diskStyles.wrap}>
        <Text style={diskStyles.muted} maxFontSizeMultiplier={MAX_FONT_SCALE}>Could not load disk information.</Text>
        <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} style={{ marginTop: 10, backgroundColor: COLORS.bgElevatedHi }} />
      </View>
    );
  }
  if (loading) return <View style={diskStyles.wrap}><ActivityIndicator color={COLORS.accent} /></View>;
  if (records.length === 0) return null;
  return (
    <View style={diskStyles.wrap}>
      <Text style={diskStyles.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>Hard disks</Text>
      {records.map((r, index) => (
        <View key={r.id} style={[diskStyles.row, index > 0 && diskStyles.rowDivider]}>
          <Ionicons
            name="server-outline"
            size={16}
            color={COLORS.textSecondary}
            style={{ marginTop: 2 }}
          />
          <View style={{ flex: 1 }}>
            <Text style={diskStyles.disk} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {r.diskName}{' '}
              {r.driveNumber ? (
                <Text style={diskStyles.muted}>#{r.driveNumber}</Text>
              ) : null}
            </Text>
            {r.physicalLocation ? (
              <Text style={diskStyles.muted} maxFontSizeMultiplier={MAX_FONT_SCALE}>{r.physicalLocation}</Text>
            ) : null}
            {r.folderPath ? (
              <Text style={diskStyles.path} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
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
  disabled,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={[styles.actionBtn, disabled && { opacity: 0.45 }]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Ionicons name={icon} size={16} color={COLORS.textSecondary} />
      <Text style={styles.actionBtnText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16 },
  screenTitle: {
    fontFamily: FONTS.heading,
    fontSize: 30,
    letterSpacing: -0.6,
    color: COLORS.textPrimary,
  },
  screenSubtitle: {
    marginTop: 4,
    fontFamily: FONTS.body,
    fontSize: 15,
    color: COLORS.textSecondary,
  },
  segment: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 8,
    padding: 4,
    gap: 4,
    borderRadius: 16,
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  segmentItem: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  segmentItemSelected: { backgroundColor: COLORS.bgElevatedHi },
  segmentText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  segmentTextSelected: { color: COLORS.textPrimary },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 60,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 16,
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  emptyBody: {
    marginTop: 6,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 120 },
  daySection: { marginBottom: 28 },
  dayHeader: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    letterSpacing: -0.2,
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  card: {
    padding: 18,
    marginBottom: 12,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  cardTitle: {
    fontSize: 17,
    lineHeight: 23,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  cardParent: {
    marginTop: 3,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  dueRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dueText: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  cardDesc: {
    marginTop: 12,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    lineHeight: 22,
  },
  blocker: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: COLORS.errorBg,
  },
  blockerText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  nextStep: {
    marginTop: 10,
    fontFamily: FONTS.body,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
  },
  primaryBtn: { marginTop: 16 },
  actionsRow: {
    marginTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  actionBtn: {
    minHeight: 48,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: COLORS.bgElevated,
  },
  actionBtnText: {
    flexShrink: 1,
    fontSize: 14.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
});

const diskStyles = StyleSheet.create({
  wrap: {
    marginTop: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: COLORS.bgElevated,
  },
  label: {
    fontSize: 13.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 8,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  disk: {
    fontSize: 15,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  muted: {
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  path: {
    marginTop: 2,
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textTertiary,
  },
});
