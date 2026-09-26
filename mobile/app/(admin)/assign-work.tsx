import React, { useEffect, useState } from 'react';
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';

import { db } from '../../lib/firebase';
import { callFn } from '../../lib/callFn';
import {
  ScreenHeader,
  GoldButton,
  OutlineButton,
} from '../../components/ui';
import { COLORS, FONTS } from '../../constants';
import type { UserDocument, UserRole } from '../../types';
import { log } from '@/lib/log';

const CREW_ROLES: UserRole[] = [
  'photographer',
  'videographer',
  'team_lead',
  'editor',
];

type ParentType = 'booking' | 'weddingEvent';

function todayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseYmdToMillis(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return null;
  const d = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    12,
    0,
    0,
    0,
  );
  if (
    Number.isNaN(d.getTime()) ||
    d.getFullYear() !== Number(m[1]) ||
    d.getMonth() !== Number(m[2]) - 1 ||
    d.getDate() !== Number(m[3])
  ) return null;
  return d.getTime();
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
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [workDate, setWorkDate] = useState(todayYmd());
  const [parentType, setParentType] = useState<ParentType>(
    params.parentType === 'weddingEvent' ? 'weddingEvent' : 'booking',
  );
  const [parentId, setParentId] = useState(
    params.parentId || params.bookingId || '',
  );
  const [weddingId, setWeddingId] = useState(params.weddingId || '');
  const [eventId, setEventId] = useState(params.eventId || '');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (params.parentType === 'weddingEvent') setParentType('weddingEvent');
    if (params.parentType === 'booking') setParentType('booking');
    if (params.parentId) setParentId(String(params.parentId));
    if (params.bookingId) setParentId(String(params.bookingId));
    if (params.weddingId) setWeddingId(String(params.weddingId));
    if (params.eventId) setEventId(String(params.eventId));
  }, [params.parentType, params.parentId, params.bookingId, params.weddingId, params.eventId]);

  const { data: crew = [], isLoading: loadingCrew } = useQuery({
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
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      } catch (err) {
        log.warn('assign-work crew query', err);
        const snap = await getDocs(query(collection(db, 'users'), limit(200)));
        return snap.docs
          .map((d) => ({ uid: d.id, ...d.data() } as UserDocument))
          .filter((u) => CREW_ROLES.includes(u.role))
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      }
    },
  });

  const selected = crew.find((c) => c.uid === assigneeUid);

  async function submit() {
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

    setSubmitting(true);
    try {
      if (parentType === 'booking') {
        const bookingId = parentId.trim() || String(params.bookingId || '');
        if (!bookingId) {
          Alert.alert('Parent id required', 'Enter the booking id.');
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
        });
      } else {
        const wid = weddingId.trim();
        const eid = eventId.trim();
        if (!wid || !eid) {
          Alert.alert(
            'Wedding + event required',
            'Enter weddingId and eventId for wedding event assignments.',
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
        });
      }
      Alert.alert('Assigned', 'Work assignment created.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not assign work';
      Alert.alert('Error', msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Assign work" onBack={() => router.back()} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.label}>Assignee</Text>
          {loadingCrew ? (
            <ActivityIndicator color={COLORS.accent} style={{ marginVertical: 12 }} />
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.crewRow}
            >
              {crew.map((c) => (
                <TouchableOpacity
                  key={c.uid}
                  style={[
                    styles.crewChip,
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
            </ScrollView>
          )}
          {selected ? (
            <Text style={styles.selectedHint}>Selected: {selected.name}</Text>
          ) : null}

          <Text style={styles.label}>Title</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Cover reception B-roll"
            placeholderTextColor={COLORS.textTertiary}
          />

          <Text style={styles.label}>Description</Text>
          <TextInput
            style={[styles.input, styles.textarea]}
            value={description}
            onChangeText={setDescription}
            placeholder="Optional notes for the assignee"
            placeholderTextColor={COLORS.textTertiary}
            multiline
            textAlignVertical="top"
          />

          <Text style={styles.label}>Work date (YYYY-MM-DD)</Text>
          <TextInput
            style={styles.input}
            value={workDate}
            onChangeText={setWorkDate}
            placeholder="2026-08-27"
            placeholderTextColor={COLORS.textTertiary}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.label}>Parent type</Text>
          <View style={styles.segment}>
            {(['booking', 'weddingEvent'] as ParentType[]).map((t) => (
              <TouchableOpacity
                key={t}
                style={[styles.segmentBtn, parentType === t && styles.segmentActive]}
                onPress={() => setParentType(t)}
              >
                <Text
                  style={[
                    styles.segmentText,
                    parentType === t && styles.segmentTextActive,
                  ]}
                >
                  {t === 'booking' ? 'Booking' : 'Wedding event'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {parentType === 'booking' ? (
            <>
              <Text style={styles.label}>Booking id</Text>
              <TextInput
                style={styles.input}
                value={parentId}
                onChangeText={setParentId}
                placeholder="booking document id"
                placeholderTextColor={COLORS.textTertiary}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </>
          ) : (
            <>
              <Text style={styles.label}>Wedding id</Text>
              <TextInput
                style={styles.input}
                value={weddingId}
                onChangeText={setWeddingId}
                placeholder="wedding document id"
                placeholderTextColor={COLORS.textTertiary}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Text style={styles.label}>Event id</Text>
              <TextInput
                style={styles.input}
                value={eventId}
                onChangeText={setEventId}
                placeholder="event document id"
                placeholderTextColor={COLORS.textTertiary}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </>
          )}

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
