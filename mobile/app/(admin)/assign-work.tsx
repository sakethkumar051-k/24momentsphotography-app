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
import { callFn, userErrorMessage } from '../../lib/callFn';
import {
  ScreenHeader,
  EmptyState,
  GoldButton,
  OutlineButton,
  Input,
} from '../../components/ui';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../../constants';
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

/** "team_lead" -> "Team lead" */
function sentence(value: string | undefined | null): string {
  const text = String(value ?? '').replace(/_/g, ' ');
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

function ChoiceRow({
  label,
  subtitle,
  selected,
  onPress,
}: {
  label: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      accessibilityLabel={subtitle ? `${label}, ${subtitle}` : label}
      style={[styles.choice, selected && styles.choiceActive]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.choiceBody}>
        <Text style={styles.choiceText} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {label}
        </Text>
        {subtitle ? (
          <Text style={styles.choiceSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>{subtitle}</Text>
        ) : null}
      </View>
      <Ionicons
        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
        size={22}
        color={selected ? COLORS.accent : COLORS.textTertiary}
      />
    </TouchableOpacity>
  );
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
      const msg = userErrorMessage(err, 'Could not assign work');
      Alert.alert('Error', msg);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  const workDateLabel = new Date(`${workDate}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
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
          <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Team member
          </Text>
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={18} color={COLORS.textTertiary} />
            <TextInput accessibilityLabel="Search team members" style={styles.searchInput} value={crewSearch} onChangeText={setCrewSearch} placeholder="Search name or role" placeholderTextColor={COLORS.textTertiary} maxFontSizeMultiplier={MAX_FONT_SCALE} />
          </View>
          {loadingCrew ? (
            <ActivityIndicator color={COLORS.accent} style={{ marginVertical: 12 }} />
          ) : crewError ? (
            <EmptyState icon="alert-circle-outline" title="Couldn’t load the crew" subtitle="Try again to choose an assignee." actionLabel="Try again" onAction={() => void refetchCrew()} />
          ) : (
            <View style={{ maxHeight: 280 }}><ScrollView
              nestedScrollEnabled keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 8 }}
            >
              {crewChoices.map((c) => (
                <ChoiceRow
                  key={c.uid}
                  label={c.name}
                  subtitle={sentence(c.role)}
                  selected={assigneeUid === c.uid}
                  onPress={() => setAssigneeUid(c.uid)}
                />
              ))}
            </ScrollView></View>
          )}
          {!loadingCrew && !crewError && crew.length > 0 && crewChoices.length === 0 ? <Text style={styles.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>No team members match. Try a different name or role.</Text> : null}
          {!loadingCrew && !crewError && crew.length === 0 ? <Text style={styles.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>No active crew members are available. Add or reactivate a team member first.</Text> : null}
          {selected ? (
            <Text style={styles.selectedHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>Selected: {selected.name}</Text>
          ) : null}

          <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            The work
          </Text>
          <Input
            label="What should they do?"
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Cover reception B-roll"
          />
          <Input
            label="Instructions (optional)"
            value={description}
            onChangeText={setDescription}
            placeholder="Optional notes for the assignee"
            multiline
          />

          <Text style={styles.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>Work date</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Choose work date, ${new Date(`${workDate}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}`}
            style={styles.dateButton}
            onPress={() => setShowDatePicker(true)}
            activeOpacity={0.7}
          >
            <Ionicons name="calendar-outline" size={20} color={COLORS.textSecondary} />
            <Text style={styles.dateText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{workDateLabel}</Text>
            <Text style={styles.linkText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Change</Text>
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

          <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Work is for
          </Text>
          <View style={styles.segment} accessibilityRole="tablist">
            {(['booking', 'weddingEvent'] as ParentType[]).map((t) => (
              <TouchableOpacity
                key={t}
                style={[styles.segmentBtn, parentType === t && styles.segmentActive]}
                onPress={() => { setParentType(t); setProjectSearch(''); setParentId(''); setWeddingId(''); setEventId(''); }}
                accessibilityRole="tab"
                accessibilityState={{ selected: parentType === t }}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.segmentText,
                    parentType === t && styles.segmentTextActive,
                  ]}
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                >
                  {t === 'booking' ? 'Booking' : 'Wedding function'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>{parentType === 'booking' ? 'Choose booking' : 'Choose wedding'}</Text>
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={18} color={COLORS.textTertiary} />
            <TextInput style={styles.searchInput} value={projectSearch} onChangeText={setProjectSearch} placeholder="Search by name" placeholderTextColor={COLORS.textTertiary} accessibilityLabel="Search projects" maxFontSizeMultiplier={MAX_FONT_SCALE} />
          </View>
          {loadingProjects ? <ActivityIndicator color={COLORS.accent} /> : projectError ? (
            <View><Text style={styles.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>Projects could not load.</Text><OutlineButton title="Retry" onPress={() => setProjectRetry(value => value + 1)} style={{ marginTop: 8 }} /></View>
          ) : (
            <View style={{ maxHeight: 240 }}>
              <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
                {parentChoices.length === 0 ? <Text style={styles.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>No matching {parentType === 'booking' ? 'bookings' : 'weddings'} found.</Text> : null}
                {parentChoices.map(item => (
                  <ChoiceRow
                    key={item.id}
                    label={item.label}
                    selected={(parentType === 'booking' ? parentId : weddingId) === item.id}
                    onPress={() => { if (parentType === 'booking') setParentId(item.id); else { setWeddingId(item.id); setEventId(''); } }}
                  />
                ))}
              </ScrollView>
            </View>
          )}
          {parentType === 'weddingEvent' && !!weddingId ? <>
            <Text style={styles.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>Choose function</Text>
            {loadingEvents ? <ActivityIndicator color={COLORS.accent} /> : eventError ? <View><Text style={styles.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>Functions could not load.</Text><OutlineButton title="Retry" onPress={() => setProjectRetry(value => value + 1)} style={{ marginTop: 8 }} /></View> : events.length === 0 ? <Text style={styles.hint} maxFontSizeMultiplier={MAX_FONT_SCALE}>No functions yet. Add a function to this wedding before assigning work.</Text> : (
              <View style={{ gap: 8 }}>
                {events.map(item => (
                  <ChoiceRow
                    key={item.id}
                    label={item.label}
                    selected={eventId === item.id}
                    onPress={() => setEventId(item.id)}
                  />
                ))}
              </View>
            )}
          </> : null}

          <OutlineButton
            title="Cancel"
            onPress={() => router.back()}
            style={{ marginTop: 28 }}
          />
        </ScrollView>
        <View style={styles.footer}>
          <GoldButton
            title="Create assignment"
            onPress={submit}
            loading={submitting}
            size="lg"
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingHorizontal: 20, paddingBottom: 32 },
  sectionTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginTop: 24,
    marginBottom: 12,
  },
  label: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
    marginBottom: 8,
    marginTop: 16,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 52,
    backgroundColor: COLORS.bgInput,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 16,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
  },
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    backgroundColor: COLORS.bgInput,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
  },
  dateText: { flex: 1, fontSize: 16, fontFamily: FONTS.body, color: COLORS.textPrimary },
  linkText: { fontSize: 15, fontFamily: FONTS.bodySemiBold, color: COLORS.accent },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  choiceActive: {
    backgroundColor: COLORS.accentBgSofter,
    borderColor: COLORS.accent,
  },
  choiceBody: { flex: 1, minWidth: 0 },
  choiceText: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  choiceSub: {
    marginTop: 2,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  hint: {
    marginTop: 8,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  selectedHint: {
    marginTop: 10,
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.md,
    padding: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: { backgroundColor: COLORS.bgElevatedHi },
  segmentText: {
    fontSize: 15,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
  },
  segmentTextActive: { fontFamily: FONTS.bodySemiBold, color: COLORS.textPrimary },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: COLORS.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
});
