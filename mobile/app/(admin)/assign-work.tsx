import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../lib/firebase';
import { callFn } from '../../lib/callFn';
import {
  ScreenHeader,
  EmptyState,
  GoldButton,
  OutlineButton,
} from '../../components/ui';
import { COLORS, FONTS } from '../../constants';
import type { UserDocument, UserRole } from '../../types';
import { log } from '@/lib/log';
import { parseYmdToMillis } from '../../lib/validators';
import { WEDDING_EVENT_LABELS } from '../../types';
import { serviceTypeLabel } from '../../lib/serviceTypeLabel';

const CREW_ROLES: UserRole[] = [
  'photographer',
  'videographer',
  'team_lead',
  'editor',
];

type ParentType = 'booking' | 'weddingEvent';

const newRequestId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

function todayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function AdminAssignWorkScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    parentType?: string;
    parentId?: string;
    bookingId?: string;
    weddingId?: string;
    eventId?: string;
  }>();

  const [assigneeUid, setAssigneeUid] = useState('');
  const [crewSearch, setCrewSearch] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [workDate, setWorkDate] = useState(todayYmd());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [parentType, setParentType] = useState<ParentType>(
    params.parentType === 'weddingEvent' ? 'weddingEvent' : 'booking',
  );
  const [parentId, setParentId] = useState(
    params.parentId || params.bookingId || '',
  );
  const [weddingId, setWeddingId] = useState(params.weddingId || '');
  const [eventId, setEventId] = useState(params.eventId || '');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const requestId = useRef(newRequestId());
  const [projectSearch, setProjectSearch] = useState('');
  const [bookings, setBookings] = useState<{ id: string; label: string }[]>([]);
  const [weddings, setWeddings] = useState<{ id: string; label: string }[]>([]);
  const [events, setEvents] = useState<{ id: string; label: string }[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [projectError, setProjectError] = useState(false);
  const [projectRetry, setProjectRetry] = useState(0);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [eventError, setEventError] = useState(false);


  useEffect(() => {
    if (params.parentType === 'weddingEvent') setParentType('weddingEvent');
    if (params.parentType === 'booking') setParentType('booking');
    if (params.parentId) setParentId(String(params.parentId));
    if (params.bookingId) setParentId(String(params.bookingId));
    if (params.weddingId) setWeddingId(String(params.weddingId));
    if (params.eventId) setEventId(String(params.eventId));
  }, [params.parentType, params.parentId, params.bookingId, params.weddingId, params.eventId]);

  // The screen stays mounted in the tab navigator, so every visit (and every
  // successful submit) starts a fresh form with a fresh idempotency key.
  // Re-using the old key would make the server reject the next assignment.
  const resetForm = useCallback(() => {
    requestId.current = newRequestId();
    setAssigneeUid('');
    setCrewSearch('');
    setTitle('');
    setDescription('');
    setWorkDate(todayYmd());
    setShowDatePicker(false);
    setProjectSearch('');
    setParentType(params.parentType === 'weddingEvent' ? 'weddingEvent' : 'booking');
    setParentId(String(params.parentId || params.bookingId || ''));
    setWeddingId(String(params.weddingId || ''));
    setEventId(String(params.eventId || ''));
  }, [params.parentType, params.parentId, params.bookingId, params.weddingId, params.eventId]);

  useFocusEffect(useCallback(() => {
    if (!submittingRef.current) resetForm();
  }, [resetForm]));

  const { data: crew = [], isLoading: loadingCrew, error: crewError, refetch: refetchCrew } = useQuery({
    queryKey: ['admin-crew-assign'],
    queryFn: async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'users'),
            where('role', 'in', CREW_ROLES),
            limit(100),
          ),
        );
        return snap.docs
          .map((d) => ({ uid: d.id, ...d.data() } as UserDocument))
          .filter((u) => u.isActive !== false)
          .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true }));
      } catch (err) {
        log.warn('assign-work crew query', err);
        const snap = await getDocs(query(collection(db, 'users'), limit(200)));
        return snap.docs
          .map((d) => ({ uid: d.id, ...d.data() } as UserDocument))
          .filter((u) => CREW_ROLES.includes(u.role) && u.isActive !== false)
          .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { numeric: true }));
      }
    },
  });

  useEffect(() => {
    let active = true;
    setLoadingProjects(true); setProjectError(false);
    Promise.all([
      getDocs(collection(db, 'bookings')),
      getDocs(collection(db, 'weddings')),
    ]).then(([bookingSnap, weddingSnap]) => {
      if (!active) return;
      setBookings(bookingSnap.docs.map(d => ({ id: d.id, label: `${String(d.data().customerName || d.data().serviceType || 'Booking')} · ${serviceTypeLabel(d.data().serviceType)}` })));
      setWeddings(weddingSnap.docs.map(d => ({ id: d.id, label: `${String(d.data().brideName || 'Bride')} & ${String(d.data().groomName || 'Groom')}` })));
    }).catch(err => { log.warn('assign-work project query', err); if (active) setProjectError(true); })
      .finally(() => { if (active) setLoadingProjects(false); });
    return () => { active = false; };
  }, [projectRetry]);

  useEffect(() => {
    if (!weddingId) { setEvents([]); setEventId(''); return; }
    let active = true;
    setLoadingEvents(true); setEventError(false);
    getDocs(collection(db, 'weddings', weddingId, 'events'))
      .then(snap => { if (active) setEvents(snap.docs.map(d => ({ id: d.id, label: String(d.data().customLabel || WEDDING_EVENT_LABELS[d.data().eventType as keyof typeof WEDDING_EVENT_LABELS] || 'Function') }))); })
      .catch(err => { log.warn('assign-work events query', err); if (active) setEventError(true); })
      .finally(() => { if (active) setLoadingEvents(false); });
    return () => { active = false; };
  }, [weddingId, projectRetry]);

  const selected = crew.find((c) => c.uid === assigneeUid);
  const crewChoices = crew.filter(c => `${c.name} ${c.role.replace('_', ' ')}`.toLowerCase().includes(crewSearch.trim().toLowerCase()));
  const parentChoices = (parentType === 'booking' ? bookings : weddings).filter(item => item.label.toLowerCase().includes(projectSearch.trim().toLowerCase()));


  async function submit() {
    if (submittingRef.current) return;
    if (!assigneeUid) {
      Alert.alert('Pick an assignee', 'Select a crew member for this work.');
      return;
    }
    if (!title.trim()) {
      Alert.alert('Title required', 'Give this assignment a short title.');
      return;
    }
    const millis = parseYmdToMillis(workDate);
    if (millis == null) {
      Alert.alert('Invalid date', 'Use YYYY-MM-DD for the work date.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (parentType === 'booking') {
        const bookingId = parentId.trim();
        if (!bookingId) {
          Alert.alert('Choose a booking', 'Select the booking for this work.');
          setSubmitting(false);
          return;
        }
        await callFn('upsertWorkAssignment', {
          parentType: 'booking',
          bookingId,
          assigneeUid,
          title: title.trim(),
          description: description.trim(),
          workDateMillis: millis,
          requestId: requestId.current,
        });
      } else {
        const wid = weddingId.trim();
        const eid = eventId.trim();
        if (!wid || !eid) {
          Alert.alert(
            'Choose a function',
            'Select the wedding and its function for this work.',
          );
          setSubmitting(false);
          return;
        }
        await callFn('upsertWorkAssignment', {
          parentType: 'weddingEvent',
          weddingId: wid,
          eventId: eid,
          assigneeUid,
          title: title.trim(),
          description: description.trim(),
          workDateMillis: millis,
          requestId: requestId.current,
        });
      }
      resetForm();
      Alert.alert('Assigned', 'Work assignment created.', [
        { text: 'Assign another', style: 'cancel' },
        { text: 'Done', onPress: () => router.back() },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not assign work';
      Alert.alert('Error', msg);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Assign work" onBack={() => router.back()} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.label}>Choose a team member</Text>
          <TextInput accessibilityLabel="Search team members" style={styles.input} value={crewSearch} onChangeText={setCrewSearch} placeholder="Search name or role" placeholderTextColor={COLORS.textTertiary} />
          {loadingCrew ? (
            <ActivityIndicator color={COLORS.accent} style={{ marginVertical: 12 }} />
          ) : crewError ? (
            <EmptyState icon="alert-circle-outline" title="Couldn’t load the crew" subtitle="Try again to choose an assignee." actionLabel="Try again" onAction={() => void refetchCrew()} />
          ) : (
            <View style={{ maxHeight: 260 }}><ScrollView
              nestedScrollEnabled keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 8 }}
            >
              {crewChoices.map((c) => (
                <TouchableOpacity
                  key={c.uid}
                  accessibilityRole="button" accessibilityState={{ selected: assigneeUid === c.uid }}
                  style={[
                    styles.crewChip, { minHeight: 56 },
                    assigneeUid === c.uid && styles.crewChipActive,
                  ]}
                  onPress={() => setAssigneeUid(c.uid)}
                >
                  <Text
                    style={[
                      styles.crewChipText,
                      assigneeUid === c.uid && styles.crewChipTextActive,
                    ]}
                  >
                    {c.name}
                  </Text>
                  <Text style={styles.crewRole}>{c.role.replace('_', ' ')}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView></View>
          )}
          {!loadingCrew && !crewError && crew.length > 0 && crewChoices.length === 0 ? <Text style={styles.selectedHint}>No team members match. Try a different name or role.</Text> : null}
          {!loadingCrew && !crewError && crew.length === 0 ? <Text style={styles.selectedHint}>No active crew members are available. Add or reactivate a team member first.</Text> : null}
          {selected ? (
            <Text style={styles.selectedHint}>Selected: {selected.name}</Text>
          ) : null}

          <Text style={styles.label}>What should they do?</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Cover reception B-roll"
            placeholderTextColor={COLORS.textTertiary}
          />

          <Text style={styles.label}>Instructions (optional)</Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            value={description}
            onChangeText={setDescription}
            placeholder="Optional notes for the assignee"
            placeholderTextColor={COLORS.textTertiary}
            multiline
            textAlignVertical="top"
          />

          <Text style={styles.label}>Work date</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Choose work date, ${new Date(`${workDate}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`}
            style={[styles.input, styles.dateButton]}
            onPress={() => setShowDatePicker(true)}
          >
            <Text style={styles.dateText}>{new Date(`${workDate}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</Text>
            <Ionicons name="calendar-outline" size={20} color={COLORS.accent} />
          </TouchableOpacity>
          {showDatePicker ? <DateTimePicker
            value={new Date(`${workDate}T12:00:00`)}
            mode="date"
            themeVariant="dark"
            accentColor={COLORS.accent}
            display={Platform.OS === 'ios' ? 'inline' : 'default'}
            onChange={(_event, selected) => {
              if (Platform.OS !== 'ios') setShowDatePicker(false);
              if (selected) setWorkDate(`${selected.getFullYear()}-${String(selected.getMonth() + 1).padStart(2, '0')}-${String(selected.getDate()).padStart(2, '0')}`);
            }}
          /> : null}
          {showDatePicker && Platform.OS === 'ios' ? <OutlineButton title="Done choosing date" onPress={() => setShowDatePicker(false)} style={{ marginTop: 8 }} /> : null}

          <Text style={styles.label}>Work is for</Text>
          <View style={styles.segment}>
            {(['booking', 'weddingEvent'] as ParentType[]).map((t) => (
              <TouchableOpacity
                key={t}
                style={[styles.segmentBtn, parentType === t && styles.segmentActive]}
                onPress={() => { setParentType(t); setProjectSearch(''); setParentId(''); setWeddingId(''); setEventId(''); }}
              >
                <Text
                  style={[
                    styles.segmentText,
                    parentType === t && styles.segmentTextActive,
                  ]}
                >
                  {t === 'booking' ? 'Booking' : 'Wedding function'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>{parentType === 'booking' ? 'Choose booking' : 'Choose wedding'}</Text>
          <TextInput style={styles.input} value={projectSearch} onChangeText={setProjectSearch} placeholder="Search by name" placeholderTextColor={COLORS.textTertiary} accessibilityLabel="Search projects" />
          {loadingProjects ? <ActivityIndicator color={COLORS.accent} /> : projectError ? (
            <View><Text style={styles.selectedHint}>Projects could not load.</Text><OutlineButton title="Retry" onPress={() => setProjectRetry(value => value + 1)} /></View>
          ) : (
            <View style={{ maxHeight: 220 }}>
              <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {parentChoices.length === 0 ? <Text style={styles.selectedHint}>No matching {parentType === 'booking' ? 'bookings' : 'weddings'} found.</Text> : null}
                {parentChoices.map(item => (
                  <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityState={{ selected: (parentType === 'booking' ? parentId : weddingId) === item.id }}
                    style={[styles.crewChip, { marginBottom: 8 }, (parentType === 'booking' ? parentId : weddingId) === item.id && styles.crewChipActive]}
                    onPress={() => { if (parentType === 'booking') setParentId(item.id); else { setWeddingId(item.id); setEventId(''); } }}>
                    <Text style={[styles.crewChipText, (parentType === 'booking' ? parentId : weddingId) === item.id && styles.crewChipTextActive]}>{item.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}
          {parentType === 'weddingEvent' && !!weddingId ? <>
            <Text style={styles.label}>Choose function</Text>
            {loadingEvents ? <ActivityIndicator color={COLORS.accent} /> : eventError ? <View><Text style={styles.selectedHint}>Functions could not load.</Text><OutlineButton title="Retry" onPress={() => setProjectRetry(value => value + 1)} /></View> : events.length === 0 ? <Text style={styles.selectedHint}>No functions yet. Add a function to this wedding before assigning work.</Text> : events.map(item => (
              <TouchableOpacity key={item.id} accessibilityRole="button" accessibilityState={{ selected: eventId === item.id }}
                style={[styles.crewChip, { marginBottom: 8 }, eventId === item.id && styles.crewChipActive]} onPress={() => setEventId(item.id)}>
                <Text style={[styles.crewChipText, eventId === item.id && styles.crewChipTextActive]}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </> : null}

          <GoldButton
            title="Create assignment"
            onPress={submit}
            loading={submitting}
            style={{ marginTop: 8 }}
          />
          <OutlineButton
            title="Cancel"
            onPress={() => router.back()}
            style={{ marginTop: 10 }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingHorizontal: 16, paddingBottom: 110 },
  label: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    marginBottom: 8,
    marginTop: 12,
  },
  input: {
    backgroundColor: COLORS.bgInput,
    borderWidth: 1,
    borderColor: COLORS.inputBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
  },
  textarea: { minHeight: 90 },
  dateButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48 },
  dateText: { flex: 1, fontSize: 15, fontFamily: FONTS.body, color: COLORS.textPrimary },
  crewRow: { gap: 8, paddingBottom: 4 },
  crewChip: {
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: 120,
  },
  crewChipActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentBg,
  },
  crewChipText: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  crewChipTextActive: { color: COLORS.accent },
  crewRole: {
    marginTop: 2,
    fontSize: 11,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    textTransform: 'capitalize',
  },
  selectedHint: {
    marginTop: 8,
    fontSize: 12,
    fontFamily: FONTS.body,
    color: COLORS.accent,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgElevated,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentActive: { backgroundColor: COLORS.accentBg },
  segmentText: {
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
  },
  segmentTextActive: { color: COLORS.accent },
});
