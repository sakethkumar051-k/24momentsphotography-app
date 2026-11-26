import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  doc,
  updateDoc,
  onSnapshot,
  query,
  where,
  getDocs,
  collection,
  Timestamp,
  arrayUnion,
} from 'firebase/firestore';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../../../../lib/firebase';
import { useAuth } from '../../../../../hooks/useAuth';
import {
  ScreenHeader,
  GoldButton,
  OutlineButton,
} from '../../../../../components/ui';
import ProgressStageControl from '../../../../../components/ProgressStageControl';
import {
  COLORS,
  FONTS,
  GPS_INTERVAL_MS,
  ASYNC_STORAGE_KEYS,
  WEDDING_EVENT_FULL_LABELS,
  WEDDING_EVENT_ICONS,
  WEDDING_EVENT_STATUS_LABELS,
  formatDate,
} from '../../../../../constants';
import type {
  WeddingEventDocument,
} from '../../../../../types';
import { log } from '@/lib/log';
import { crewStageOptions, parseWorkHours } from '../../../../../lib/workflow';
import {
  LOCATION_OFF_NOTICE,
  confirmStartWithActiveWork,
  findOtherActiveWork,
  openAppSettings,
  requestWorkLocation,
} from '../../../../../lib/crew-work-guard';
import { startWeddingWorkSession, completeWeddingWorkSession } from '../../../../../lib/wedding-work-session';

export default function WeddingEventJobScreen() {
  const params = useLocalSearchParams<{
    weddingId?: string | string[];
    eventId?: string | string[];
  }>();
  const weddingId = Array.isArray(params.weddingId)
    ? params.weddingId[0]
    : params.weddingId;
  const eventId = Array.isArray(params.eventId)
    ? params.eventId[0]
    : params.eventId;
  const { userDoc } = useAuth();
  const router = useRouter();

  const [event, setEvent] = useState<WeddingEventDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [workLogId, setWorkLogId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [showWorkModal, setShowWorkModal] = useState(false);
  const [hoursWorked, setHoursWorked] = useState('');
  const [workNotes, setWorkNotes] = useState('');
  const [locationOff, setLocationOff] = useState(false);
  const actionBusy = useRef(false);

  const gpsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const gpsFailuresRef = useRef(0);
  const MAX_GPS_FAILURES = 5;

  // Realtime event listener
  useEffect(() => {
    if (!weddingId || !eventId) { setLoading(false); setLoadError('Event unavailable.'); return; }
    setLoading(true);
    setLoadError(null);
    setEvent(null);
    let cancelled = false;
    const unsub = onSnapshot(
      doc(db, 'weddings', weddingId, 'events', eventId),
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setEvent({
            ...(snap.data() as WeddingEventDocument),
            id: snap.id,
          });
        } else {
          setEvent(null);
          setLoadError('Event not found. Ask the studio to check your assignment.');
        }
        setLoading(false);
      },
      (err) => {
        if (cancelled) return;
        log.warn('event listener error', err);
        setEvent(null);
        setLoadError('Could not load the event. Check your connection and assignment with the studio.');
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [weddingId, eventId, retry]);

  // Reconcile with durable own logs rather than trusting device-local keys.
  useEffect(() => {
    if (!event || !userDoc?.uid || !weddingId || !eventId) return;
    let cancelled = false;
    const key = `${weddingId}:${eventId}`;
    setRestoringSession(true);
    setSessionError(null);
    setWorkLogId(null);
    void (async () => {
      const [storedId, storedJob] = await AsyncStorage.multiGet([
        ASYNC_STORAGE_KEYS.activeWorkLogId, ASYNC_STORAGE_KEYS.activeBookingId,
      ]);
      const records = await getDocs(query(collection(db, 'workLogs'),
        where('photographerId', '==', userDoc.uid), where('parentId', '==', `${weddingId}__${eventId}`)));
      if (cancelled) return;
      const active = records.docs.filter(record => !record.data().submittedAt);
      const restored = active.find(record => record.id === storedId[1]) ?? active[0];
      if (String(event.status) === 'cancelled' || !restored) {
        if (storedJob[1] === key) await AsyncStorage.multiRemove([
          ASYNC_STORAGE_KEYS.activeWorkLogId, ASYNC_STORAGE_KEYS.activeBookingId,
        ]);
        return;
      }
      setWorkLogId(restored.id);
      const otherActive = event.status === 'in_progress' && storedId[1] && storedJob[1] !== key
        ? await findOtherActiveWork(key, userDoc.uid)
        : null;
      if (cancelled) return;
      if (event.status === 'in_progress' && !otherActive) {
        await AsyncStorage.multiSet([[ASYNC_STORAGE_KEYS.activeWorkLogId, restored.id], [ASYNC_STORAGE_KEYS.activeBookingId, key]]);
        const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
        if (cancelled) return;
        const granted = permission?.status === 'granted';
        setLocationOff(!granted);
        if (granted) startGps(restored.id);
      } else if (['completed', 'delivered'].includes(event.status) && storedJob[1] === key) {
        await AsyncStorage.multiRemove([ASYNC_STORAGE_KEYS.activeWorkLogId, ASYNC_STORAGE_KEYS.activeBookingId]);
      }
    })().catch(error => {
      if (!cancelled) { log.warn('Could not restore event session', error); setSessionError('Could not restore your work session. Try again before starting or completing work.'); }
    }).finally(() => { if (!cancelled) setRestoringSession(false); });
    return () => { cancelled = true; stopGps(); };
  }, [event?.id, event?.status, userDoc?.uid, weddingId, eventId, retry]);

  const stopGps = useCallback(() => {
    if (gpsIntervalRef.current) {
      clearInterval(gpsIntervalRef.current);
      gpsIntervalRef.current = null;
    }
  }, []);

  const startGps = useCallback(
    (logId: string) => {
      if (gpsIntervalRef.current) clearInterval(gpsIntervalRef.current);
      gpsFailuresRef.current = 0;
      gpsIntervalRef.current = setInterval(async () => {
        try {
          const loc = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          await updateDoc(doc(db, 'workLogs', logId), {
            gpsLog: arrayUnion({
              lat: loc.coords.latitude,
              lng: loc.coords.longitude,
              timestamp: Timestamp.now(),
            }),
          });
          gpsFailuresRef.current = 0;
        } catch (err) {
          gpsFailuresRef.current += 1;
          if (gpsFailuresRef.current >= MAX_GPS_FAILURES) {
            log.warn('stopping GPS after repeated errors', err);
            stopGps();
          }
        }
      }, GPS_INTERVAL_MS);
    },
    [stopGps],
  );

  // Coming back from Settings with location now allowed resumes arrival tracking.
  useEffect(() => {
    if (!locationOff || !workLogId) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void Location.getForegroundPermissionsAsync().then((permission) => {
        if (permission.status !== 'granted') return;
        setLocationOff(false);
        startGps(workLogId);
      }).catch(() => {});
    });
    return () => sub.remove();
  }, [locationOff, workLogId, startGps]);

  async function startJob() {
    if (!event || !userDoc || !weddingId || !eventId || actionBusy.current || restoringSession || sessionError) return;
    actionBusy.current = true;
    setActionLoading(true);
    try {
      const otherActive = await findOtherActiveWork(`${weddingId}:${eventId}`, userDoc.uid);
      if (otherActive && !(await confirmStartWithActiveWork(otherActive, href => router.push(href as never)))) return;
      // Location confirms arrival but never blocks the function from starting.
      const granted = await requestWorkLocation();
      const id = await startWeddingWorkSession({ weddingId, eventId, uid: userDoc.uid, workLogId: workLogId ?? undefined });
      await AsyncStorage.multiSet([[ASYNC_STORAGE_KEYS.activeWorkLogId, id], [ASYNC_STORAGE_KEYS.activeBookingId, `${weddingId}:${eventId}`]]);
      setWorkLogId(id);
      setLocationOff(!granted);
      if (granted) startGps(id);
    } catch (err) {
      log.warn('start job failed', err);
      Alert.alert('Could not start the event', err instanceof Error ? err.message : 'Please try again.');
    } finally { actionBusy.current = false; setActionLoading(false); }
  }

  async function completeJob() {
    if (!event || !weddingId || !eventId || !userDoc || actionBusy.current) return;
    const hours = parseWorkHours(hoursWorked);
    if (hours === null) { Alert.alert('Invalid hours', 'Enter hours between 0.5 and 24.'); return; }
    if (!workLogId) { Alert.alert('No active session', 'Restore or start your work session before recording your hours.'); return; }
    actionBusy.current = true;
    setActionLoading(true);
    try {
      stopGps();
      await completeWeddingWorkSession({ weddingId, eventId, uid: userDoc.uid, workLogId, hoursWorked: hours, notes: workNotes });
      const storedJob = await AsyncStorage.getItem(ASYNC_STORAGE_KEYS.activeBookingId);
      if (storedJob === `${weddingId}:${eventId}`) await AsyncStorage.multiRemove([ASYNC_STORAGE_KEYS.activeWorkLogId, ASYNC_STORAGE_KEYS.activeBookingId]);
      setWorkLogId(null);
      setShowWorkModal(false);
      setHoursWorked('');
      setWorkNotes('');
      Alert.alert('Work recorded', 'Your hours are saved. Thank you!');
    } catch (err) {
      if (event.status === 'in_progress' && !locationOff) startGps(workLogId);
      log.warn('complete job failed', err);
      Alert.alert('Could not complete the event', err instanceof Error ? err.message : 'Please try again.');
    } finally { actionBusy.current = false; setActionLoading(false); }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={COLORS.accent} size="large" />
      </SafeAreaView>
    );
  }

  if (!event || loadError) return <SafeAreaView style={styles.center}>
    <Text style={{ color: COLORS.textPrimary, textAlign: 'center', padding: 24 }}>{loadError || 'Event unavailable.'}</Text>
    <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} />
    <OutlineButton title="Go back" onPress={() => router.back()} style={{ marginTop: 12 }} />
  </SafeAreaView>;

  const eventDate = event.eventDate?.toDate?.() ?? null;

  // Couple/customer details are denormalized onto the event doc by the
  // admin editor and the inquiry flow. Crew cannot read the parent wedding
  // doc (firestore.rules), so the event copy is the reliable source.
  const brideName = event.brideName ?? null;
  const groomName = event.groomName ?? null;
  const customerName = event.customerName ?? null;
  const customerPhone = event.customerPhone ?? null;

  // Figure out this user's side/role on the event.
  const uid = userDoc?.uid;
  const mySide: 'bride' | 'groom' | null = uid
    ? event.brideSide.teamLeadId === uid ||
      event.brideSide.photographerIds.includes(uid) ||
      event.brideSide.videographerIds.includes(uid)
      ? 'bride'
      : event.groomSide.teamLeadId === uid ||
          event.groomSide.photographerIds.includes(uid) ||
          event.groomSide.videographerIds.includes(uid)
        ? 'groom'
        : null
    : null;
  const sideData = mySide
    ? mySide === 'bride'
      ? event.brideSide
      : event.groomSide
    : null;

  const myRole: 'team_lead' | 'photographer' | 'videographer' | null = uid
    ? sideData?.teamLeadId === uid
      ? 'team_lead'
      : sideData?.photographerIds.includes(uid)
        ? 'photographer'
        : sideData?.videographerIds.includes(uid)
          ? 'videographer'
          : null
    : null;

  function openMaps() {
    if (!event) return;
    const q =
      event.locationCoords
        ? `${event.locationCoords.lat},${event.locationCoords.lng}`
        : encodeURIComponent(event.location);
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`).catch(() => Alert.alert('Could not open maps', event.location));
  }

  const iconName =
    (WEDDING_EVENT_ICONS[event.eventType] as keyof typeof Ionicons.glyphMap) ||
    'calendar-outline';

  const isToday =
    !!eventDate && eventDate.toDateString() === new Date().toDateString();
  const stageOptions = mySide ? crewStageOptions(event.status) : [];

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title="Wedding Event"
        onBack={() => router.back()}
      />

      {workLogId && event.status === 'in_progress' && locationOff && (
        <View style={styles.locationOffBanner}>
          <Ionicons name="location-outline" size={14} color="#F59E0B" />
          <Text style={styles.locationOffText}>{LOCATION_OFF_NOTICE}</Text>
          <TouchableOpacity onPress={openAppSettings} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.locationOffLink}>Open Settings</Text>
          </TouchableOpacity>
        </View>
      )}
      {workLogId && event.status === 'in_progress' && !locationOff && (
        <View style={styles.gpsBanner}>
          <Ionicons name="navigate" size={12} color="#10B981" />
          <Text style={styles.gpsBannerText}>
            Location tracking is active while this event is in progress
          </Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.section}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Ionicons name={iconName} size={20} color={COLORS.accent} />
            <Text style={styles.eventName}>
              {event.customLabel || WEDDING_EVENT_FULL_LABELS[event.eventType]}
            </Text>
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>
                {WEDDING_EVENT_STATUS_LABELS[event.status]}
              </Text>
            </View>
          </View>
          <Text style={styles.couple}>
            {brideName ?? '—'} & {groomName ?? '—'}
          </Text>

          <View style={styles.row}>
            <Ionicons name="calendar" size={14} color={COLORS.textSecondary} />
            <Text style={styles.meta}>
              {eventDate ? formatDate(eventDate) : 'Date not set'}{event.startTime ? ` · ${event.startTime}${event.endTime ? `–${event.endTime}` : ''}` : ''}
            </Text>
          </View>
          <TouchableOpacity style={styles.row} onPress={openMaps}>
            <Ionicons name="location" size={14} color={COLORS.accent} />
            <Text style={[styles.meta, { color: COLORS.accent }]}>
              {event.location}
            </Text>
          </TouchableOpacity>

          {mySide && (
            <View style={styles.myRole}>
              <Text style={styles.myRoleSide}>
                {mySide === 'bride' ? 'BRIDE SIDE' : 'GROOM SIDE'}
              </Text>
              <Text style={styles.myRoleRole}>
                You are{' '}
                {myRole === 'team_lead'
                  ? 'Team Lead'
                  : myRole === 'videographer'
                    ? 'Videographer'
                    : myRole === 'photographer'
                      ? 'Photographer'
                      : 'on the team'}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>WHAT TO DO NEXT</Text>
          {!mySide && (
            <Text style={styles.helpText}>
              You’re not on this function’s crew list, so you can’t start or complete it. Ask the studio if this looks wrong.
            </Text>
          )}
          {mySide && (event.status === 'team_assigned' || (event.status === 'in_progress' && !workLogId)) && (
            <>
              <GoldButton
                title={event.status === 'in_progress' ? 'Start my work' : isToday ? 'Start Event' : 'Start Event (event is not today)'}
                onPress={startJob}
                loading={actionLoading || restoringSession}
                disabled={!!sessionError}
                icon="play"
              />
              {!isToday && (
                <Text style={styles.helpText}>
                  You can still start early, but this will mark the event
                  in-progress immediately.
                </Text>
              )}
            </>
          )}
          {sessionError && <View><Text style={styles.helpText}>{sessionError}</Text><OutlineButton title="Restore session" onPress={() => setRetry(value => value + 1)} /></View>}
          {mySide && workLogId && ['in_progress', 'completed', 'delivered'].includes(event.status) && (
            <OutlineButton
              title={event.status === 'in_progress' ? "Complete event & log hours" : "Log my hours"}
              onPress={() => setShowWorkModal(true)}
              icon="checkmark"
              disabled={actionLoading || restoringSession || !!sessionError}
              style={{ borderColor: '#10B981' }}
              textStyle={{ color: '#10B981' }}
              iconColor="#10B981"
            />
          )}
          {event.status === 'completed' && (
            <View style={styles.completedNotice}>
              <Ionicons
                name="checkmark-circle"
                size={18}
                color="#10B981"
              />
              <Text style={styles.completedText}>
                Event complete — thanks!
              </Text>
            </View>
          )}
          {event.status === 'scheduled' && (
            <Text style={styles.helpText}>
              Team is being finalized by the studio.
            </Text>
          )}
        </View>

        {stageOptions.length > 0 && (
          <View style={{ marginBottom: 12 }}>
            <ProgressStageControl
              progress={event.progress}
              target={{
                kind: 'weddingEvent',
                weddingId: weddingId!,
                eventId: eventId!,
              }}
              allowedStages={stageOptions}
              hint={event.status === 'completed'
                ? 'Record the data hand-off here. Editing and delivery are updated by the studio.'
                : 'Use “Complete event & log hours” when the function is finished.'}
            />
          </View>
        )}

        <View style={{ marginBottom: 16 }}>
          <OutlineButton
            title="Crew chat"
            icon="chatbubbles-outline"
            onPress={() =>
              router.push(
                `/(photographer)/wedding-event/${weddingId}/${eventId}/chat` as never,
              )
            }
          />
        </View>

        {sideData && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>YOUR TEAM</Text>
            {sideData.teamLeadName && (
              <TeamRow
                role="Team Lead"
                name={sideData.teamLeadName}
                isSelf={sideData.teamLeadId === uid}
                accent
              />
            )}
            {sideData.photographerNames.map((n, i) => (
              <TeamRow
                key={`p-${i}`}
                role="Photographer"
                name={n}
                isSelf={sideData.photographerIds[i] === uid}
              />
            ))}
            {sideData.videographerNames.map((n, i) => (
              <TeamRow
                key={`v-${i}`}
                role="Videographer"
                name={n}
                isSelf={sideData.videographerIds[i] === uid}
              />
            ))}
          </View>
        )}

        {(customerName || customerPhone) && <View style={styles.section}>
          <Text style={styles.sectionLabel}>CUSTOMER</Text>
          {customerName && (
            <Text style={styles.eventName}>{customerName}</Text>
          )}
          {customerPhone && (
            <TouchableOpacity
              onPress={() => { void Linking.openURL(`tel:${customerPhone}`).catch(() => Alert.alert('Could not open phone', customerPhone)); }}
              style={[styles.row, { marginTop: 6 }]}
            >
              <Ionicons name="call" size={14} color={COLORS.accent} />
              <Text style={[styles.meta, { color: COLORS.accent }]}>
                {customerPhone}
              </Text>
            </TouchableOpacity>
          )}
        </View>}
      </ScrollView>
      <Modal visible={showWorkModal} transparent animationType="slide" onRequestClose={() => { if (!actionBusy.current) setShowWorkModal(false); }}>
        <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.65)' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <SafeAreaView style={{ backgroundColor: COLORS.bgCard, padding: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
            <Text style={styles.eventName}>Record your work</Text>
            <Text style={styles.helpText}>Enter your hours before completing the event. Other crew members can still record their own hours.</Text>
            <TextInput accessibilityLabel="Hours worked" placeholder="Hours (0.5 to 24)" placeholderTextColor={COLORS.textSecondary} value={hoursWorked} onChangeText={setHoursWorked} keyboardType="decimal-pad" editable={!actionLoading} style={{ color: COLORS.textPrimary, padding: 14, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, marginVertical: 12 }} />
            <TextInput accessibilityLabel="Work notes" placeholder="Work notes (optional)" placeholderTextColor={COLORS.textSecondary} value={workNotes} onChangeText={setWorkNotes} maxLength={2000} editable={!actionLoading} multiline style={{ color: COLORS.textPrimary, padding: 14, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, minHeight: 80, marginBottom: 16 }} />
            <GoldButton title="Save hours & complete" onPress={completeJob} loading={actionLoading} />
            <OutlineButton title="Cancel" onPress={() => setShowWorkModal(false)} disabled={actionLoading} style={{ marginTop: 12 }} />
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function TeamRow({
  role,
  name,
  isSelf,
  accent,
}: {
  role: string;
  name: string;
  isSelf?: boolean;
  accent?: boolean;
}) {
  return (
    <View
      style={[
        styles.teamRow,
        accent && styles.teamRowAccent,
        isSelf && { opacity: 0.9 },
      ]}
    >
      <View
        style={[
          styles.teamAvatar,
          accent && { backgroundColor: 'rgba(201,168,76,0.2)' },
        ]}
      >
        <Text style={styles.teamAvatarText}>
          {(name[0] ?? 'T').toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.teamName}>
          {name}
          {isSelf && (
            <Text style={{ color: COLORS.accent }}> · you</Text>
          )}
        </Text>
        <Text style={styles.teamRole}>{role}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: { padding: 20, paddingBottom: 40 },

  section: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 12,
  },
  sectionLabel: {
    color: COLORS.textSecondary,
    fontSize: 10,
    letterSpacing: 1.5,
    marginBottom: 10,
    fontFamily: FONTS.bodySemiBold,
  },

  eventName: {
    flex: 1,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    fontSize: 18,
  },
  couple: {
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    fontSize: 13,
    marginBottom: 10,
  },
  statusPill: {
    backgroundColor: 'rgba(201,168,76,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusPillText: {
    color: COLORS.accent,
    fontSize: 10,
    letterSpacing: 0.5,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  meta: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
    fontSize: 13,
  },
  myRole: {
    marginTop: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.35)',
    backgroundColor: 'rgba(201,168,76,0.08)',
    borderRadius: 10,
  },
  myRoleSide: {
    color: COLORS.accent,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 10,
    letterSpacing: 1.2,
  },
  myRoleRole: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
    marginTop: 2,
  },

  teamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  teamRowAccent: {
    backgroundColor: 'rgba(201,168,76,0.05)',
    borderLeftWidth: 2,
    borderLeftColor: COLORS.accent,
    paddingLeft: 8,
    borderRadius: 6,
  },
  teamAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  teamAvatarText: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13,
  },
  teamName: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodyMedium,
    fontSize: 13,
  },
  teamRole: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
    fontSize: 11,
    marginTop: 1,
  },

  completedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(16,185,129,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
  },
  completedText: {
    color: '#10B981',
    fontFamily: FONTS.bodyMedium,
  },

  helpText: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
    fontSize: 12,
    marginTop: 8,
    lineHeight: 17,
  },

  locationOffBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginHorizontal: 20,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderColor: 'rgba(245,158,11,0.30)',
    borderWidth: 1,
    borderRadius: 8,
  },
  locationOffText: { color: '#F59E0B', fontSize: 12, fontFamily: FONTS.bodyMedium, flex: 1, minWidth: 180 },
  locationOffLink: { color: COLORS.accent, fontSize: 12, fontFamily: FONTS.bodySemiBold, textDecorationLine: 'underline' },
  gpsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: 'rgba(16,185,129,0.10)',
    borderColor: 'rgba(16,185,129,0.30)',
    borderWidth: 1,
    borderRadius: 8,
  },
  gpsBannerText: {
    color: '#10B981',
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
  },
});

// Platform import kept for potential future native differences.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _p = Platform;
