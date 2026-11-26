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
import { userErrorMessage } from '../../../../../lib/callFn';
import { advanceProgressAfterWork } from '../../../../../lib/work-progress';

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
      void advanceProgressAfterWork({ kind: 'weddingEvent', weddingId, eventId }, event.progress?.stage, 'start', event.status);
      await AsyncStorage.multiSet([[ASYNC_STORAGE_KEYS.activeWorkLogId, id], [ASYNC_STORAGE_KEYS.activeBookingId, `${weddingId}:${eventId}`]]);
      setWorkLogId(id);
      setLocationOff(!granted);
      if (granted) startGps(id);
    } catch (err) {
      log.warn('start job failed', err);
      Alert.alert('Could not start the event', userErrorMessage(err, 'Please try again.'));
    } finally { actionBusy.current = false; setActionLoading(false); }
  }

  async function completeJob() {
    if (!event || !weddingId || !eventId || !userDoc || actionBusy.current) return;
    const hours = parseWorkHours(hoursWorked);
    if (hours === null) { Alert.alert('Check the hours', 'Enter hours between 0.5 and 24.'); return; }
    if (!workLogId) { Alert.alert('No active session', 'Restore or start your work session before recording your hours.'); return; }
    actionBusy.current = true;
    setActionLoading(true);
    try {
      stopGps();
      await completeWeddingWorkSession({ weddingId, eventId, uid: userDoc.uid, workLogId, hoursWorked: hours, notes: workNotes });
      void advanceProgressAfterWork({ kind: 'weddingEvent', weddingId, eventId }, event.progress?.stage, 'complete', event.status);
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
      Alert.alert('Could not complete the event', userErrorMessage(err, 'Please try again.'));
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
    <View style={styles.stateIcon}><Ionicons name="cloud-offline-outline" size={26} color={COLORS.textSecondary} /></View>
    <Text style={styles.stateTitle} maxFontSizeMultiplier={1.35}>{loadError || 'Event unavailable.'}</Text>
    <View style={styles.stateActions}>
      <GoldButton title="Try again" onPress={() => setRetry(value => value + 1)} />
      <OutlineButton title="Go back" onPress={() => router.back()} />
    </View>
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

  const roleLabel = myRole === 'team_lead'
    ? 'Team lead'
    : myRole === 'videographer'
      ? 'Videographer'
      : myRole === 'photographer'
        ? 'Photographer'
        : 'On the team';
  const statusColor = event.status === 'in_progress' || event.status === 'completed' || event.status === 'delivered'
    ? COLORS.success
    : COLORS.info;
  const canStart = !!mySide && (event.status === 'team_assigned' || (event.status === 'in_progress' && !workLogId));
  const canLog = !!mySide && !!workLogId && ['in_progress', 'completed', 'delivered'].includes(event.status);
  const timeLine = `${eventDate ? formatDate(eventDate) : 'Date not set'}${event.startTime ? ` · ${event.startTime}${event.endTime ? `–${event.endTime}` : ''}` : ''}`;
  const callCustomer = () => {
    if (!customerPhone) return;
    void Linking.openURL(`tel:${customerPhone}`).catch(() => Alert.alert('Could not open phone', customerPhone));
  };
  const logTitle = event.status === 'in_progress' ? 'Complete & log hours' : 'Log my hours';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Wedding event"
        onBack={() => router.back()}
      />

      {workLogId && event.status === 'in_progress' && locationOff && (
        <View style={[styles.banner, { backgroundColor: COLORS.warningBg }]}>
          <Ionicons name="location-outline" size={16} color={COLORS.warning} />
          <Text style={[styles.bannerText, { color: COLORS.warning }]} maxFontSizeMultiplier={1.35}>{LOCATION_OFF_NOTICE}</Text>
          <TouchableOpacity onPress={openAppSettings} accessibilityRole="button" hitSlop={12} style={styles.bannerLink}>
            <Text style={styles.bannerLinkText} maxFontSizeMultiplier={1.35}>Open Settings</Text>
          </TouchableOpacity>
        </View>
      )}
      {workLogId && event.status === 'in_progress' && !locationOff && (
        <View style={[styles.banner, { backgroundColor: COLORS.successBg }]}>
          <Ionicons name="navigate" size={14} color={COLORS.success} />
          <Text style={[styles.bannerText, { color: COLORS.success }]} maxFontSizeMultiplier={1.35}>
            Location tracking is active while this event is in progress
          </Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Hero: what, who, when, where */}
        <View style={[styles.card, styles.hero]}>
          <View style={styles.heroTop}>
            <View style={styles.heroIcon}>
              <Ionicons name={iconName} size={22} color={COLORS.textPrimary} />
            </View>
            <View style={[styles.chip, { backgroundColor: `${statusColor}24` }]}>
              <Text style={[styles.chipText, { color: statusColor }]} maxFontSizeMultiplier={1.2}>
                {WEDDING_EVENT_STATUS_LABELS[event.status]}
              </Text>
            </View>
          </View>
          <Text style={styles.heroTitle} accessibilityRole="header" maxFontSizeMultiplier={1.35}>
            {event.customLabel || WEDDING_EVENT_FULL_LABELS[event.eventType]}
          </Text>
          <Text style={styles.couple} maxFontSizeMultiplier={1.35}>
            {brideName ?? '—'} & {groomName ?? '—'}
          </Text>

          <View style={styles.row}>
            <Ionicons name="time-outline" size={17} color={COLORS.textSecondary} />
            <Text style={styles.meta} maxFontSizeMultiplier={1.35}>{timeLine}</Text>
          </View>
          {event.location ? (
            <View style={styles.row}>
              <Ionicons name="location-outline" size={17} color={COLORS.textSecondary} />
              <Text style={styles.meta} maxFontSizeMultiplier={1.35}>{event.location}</Text>
            </View>
          ) : null}

          {mySide && (
            <View style={styles.roleRow}>
              <View style={styles.roleChip}>
                <Text style={styles.roleChipText} maxFontSizeMultiplier={1.2}>{mySide === 'bride' ? 'Bride side' : 'Groom side'}</Text>
              </View>
              <View style={styles.roleChip}>
                <Text style={styles.roleChipText} maxFontSizeMultiplier={1.2}>You: {roleLabel}</Text>
              </View>
            </View>
          )}

          {(event.location || customerPhone) ? (
            <View style={styles.heroButtons}>
              {event.location ? (
                <OutlineButton title="Directions" icon="navigate-outline" onPress={openMaps} style={styles.heroButton} />
              ) : null}
              {customerPhone ? (
                <OutlineButton title="Call" icon="call-outline" onPress={callCustomer} style={styles.heroButton} />
              ) : null}
            </View>
          ) : null}
        </View>

        {!mySide && (
          <View style={styles.notice}>
            <Ionicons name="information-circle-outline" size={20} color={COLORS.textSecondary} />
            <Text style={styles.noticeText} maxFontSizeMultiplier={1.35}>
              You’re not on this function’s crew list, so you can’t start or complete it. Ask the studio if this looks wrong.
            </Text>
          </View>
        )}
        {canStart && !isToday && (
          <View style={styles.notice}>
            <Ionicons name="calendar-outline" size={20} color={COLORS.textSecondary} />
            <Text style={styles.noticeText} maxFontSizeMultiplier={1.35}>
              This event is not today. You can still start early, but it will be marked in progress straight away.
            </Text>
          </View>
        )}
        {sessionError && (
          <View style={[styles.notice, { backgroundColor: COLORS.errorBg, flexDirection: 'column', alignItems: 'stretch' }]}>
            <Text style={[styles.noticeText, { color: COLORS.error }]} maxFontSizeMultiplier={1.35}>{sessionError}</Text>
            <OutlineButton title="Restore session" onPress={() => setRetry(value => value + 1)} />
          </View>
        )}
        {event.status === 'completed' && (
          <View style={[styles.notice, { backgroundColor: COLORS.successBg }]}>
            <Ionicons name="checkmark-circle" size={20} color={COLORS.success} />
            <Text style={[styles.noticeText, { color: COLORS.success }]} maxFontSizeMultiplier={1.35}>
              Event complete — thanks!
            </Text>
          </View>
        )}
        {event.status === 'scheduled' && (
          <View style={styles.notice}>
            <Ionicons name="people-outline" size={20} color={COLORS.textSecondary} />
            <Text style={styles.noticeText} maxFontSizeMultiplier={1.35}>
              Team is being finalized by the studio.
            </Text>
          </View>
        )}

        {stageOptions.length > 0 && (
          <View style={styles.block}>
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
                : 'Use “Complete & log hours” when the function is finished.'}
            />
          </View>
        )}

        <TouchableOpacity
          style={[styles.card, styles.linkRow, styles.block]}
          onPress={() =>
            router.push(
              `/(photographer)/wedding-event/${weddingId}/${eventId}/chat` as never,
            )
          }
          accessibilityRole="button"
          accessibilityLabel="Crew chat"
          activeOpacity={0.8}
        >
          <View style={styles.tile}>
            <Ionicons name="chatbubbles-outline" size={20} color={COLORS.textPrimary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.linkTitle} maxFontSizeMultiplier={1.35}>Crew chat</Text>
            <Text style={styles.linkSub} maxFontSizeMultiplier={1.35}>Talk to your team and the studio</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
        </TouchableOpacity>

        {sideData && (
          <View style={styles.block}>
            <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={1.35}>Your team</Text>
            <View style={[styles.card, styles.listCard]}>
              {sideData.teamLeadName && (
                <TeamRow
                  role="Team lead"
                  name={sideData.teamLeadName}
                  isSelf={sideData.teamLeadId === uid}
                  first
                />
              )}
              {sideData.photographerNames.map((n, i) => (
                <TeamRow
                  key={`p-${i}`}
                  role="Photographer"
                  name={n}
                  isSelf={sideData.photographerIds[i] === uid}
                  first={!sideData.teamLeadName && i === 0}
                />
              ))}
              {sideData.videographerNames.map((n, i) => (
                <TeamRow
                  key={`v-${i}`}
                  role="Videographer"
                  name={n}
                  isSelf={sideData.videographerIds[i] === uid}
                  first={!sideData.teamLeadName && !sideData.photographerNames.length && i === 0}
                />
              ))}
            </View>
          </View>
        )}

        {(customerName || customerPhone) && <View style={styles.block}>
          <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={1.35}>Customer</Text>
          <View style={[styles.card, styles.listCard]}>
            {customerName && (
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel} maxFontSizeMultiplier={1.35}>Name</Text>
                <Text style={styles.kvValue} maxFontSizeMultiplier={1.35}>{customerName}</Text>
              </View>
            )}
            {customerPhone && (
              <TouchableOpacity
                onPress={callCustomer}
                style={[styles.kvRow, customerName ? styles.divider : null]}
                accessibilityRole="button"
                accessibilityLabel={`Call ${customerName ?? 'customer'}`}
              >
                <Text style={styles.kvLabel} maxFontSizeMultiplier={1.35}>Phone</Text>
                <Text style={[styles.kvValue, { color: COLORS.accent }]} maxFontSizeMultiplier={1.35}>
                  {customerPhone}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>}
      </ScrollView>

      {(canStart || canLog) && (
        <View style={styles.footer}>
          {canStart && (
            <GoldButton
              title={event.status === 'in_progress' ? 'Start my work' : 'Start event'}
              onPress={startJob}
              loading={actionLoading || restoringSession}
              disabled={!!sessionError}
              icon="play"
              size="lg"
            />
          )}
          {canLog && (canStart ? (
            <OutlineButton
              title={logTitle}
              onPress={() => setShowWorkModal(true)}
              icon="checkmark"
              disabled={actionLoading || restoringSession || !!sessionError}
            />
          ) : (
            <GoldButton
              title={logTitle}
              onPress={() => setShowWorkModal(true)}
              icon="checkmark"
              disabled={actionLoading || restoringSession || !!sessionError}
              size="lg"
            />
          ))}
        </View>
      )}

      <Modal visible={showWorkModal} transparent animationType="slide" onRequestClose={() => { if (!actionBusy.current) setShowWorkModal(false); }}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <SafeAreaView style={styles.modalSheet} edges={['bottom']}>
            <View style={styles.grabber} />
            <Text style={styles.modalTitle} accessibilityRole="header" maxFontSizeMultiplier={1.35}>Record your work</Text>
            <Text style={styles.modalSub} maxFontSizeMultiplier={1.35}>Enter your hours before completing the event. Other crew members can still record their own hours.</Text>
            <Text style={styles.fieldLabel} maxFontSizeMultiplier={1.35}>Hours worked</Text>
            <TextInput accessibilityLabel="Hours worked" placeholder="0.5 to 24" placeholderTextColor={COLORS.textTertiary} value={hoursWorked} onChangeText={setHoursWorked} keyboardType="decimal-pad" editable={!actionLoading} style={styles.input} maxFontSizeMultiplier={1.35} />
            <Text style={styles.fieldLabel} maxFontSizeMultiplier={1.35}>Notes (optional)</Text>
            <TextInput accessibilityLabel="Work notes" placeholder="Anything the studio should know" placeholderTextColor={COLORS.textTertiary} value={workNotes} onChangeText={setWorkNotes} maxLength={2000} editable={!actionLoading} multiline style={[styles.input, { minHeight: 96, textAlignVertical: 'top' }]} maxFontSizeMultiplier={1.35} />
            <GoldButton title="Save hours & complete" onPress={completeJob} loading={actionLoading} size="lg" style={{ marginTop: 8 }} />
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
  first,
}: {
  role: string;
  name: string;
  isSelf?: boolean;
  first?: boolean;
}) {
  return (
    <View style={[styles.teamRow, !first && styles.divider]}>
      <View style={[styles.teamAvatar, isSelf && { backgroundColor: COLORS.accentBg }]}>
        <Text style={styles.teamAvatarText} maxFontSizeMultiplier={1.2}>
          {(name[0] ?? 'T').toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.teamName} maxFontSizeMultiplier={1.35}>
          {name}
          {isSelf && (
            <Text style={{ color: COLORS.textSecondary }}> · you</Text>
          )}
        </Text>
        <Text style={styles.teamRole} maxFontSizeMultiplier={1.35}>{role}</Text>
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
    padding: 24,
  },
  stateIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: COLORS.bgElevated, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  stateTitle: { fontSize: 18, fontFamily: FONTS.headingMedium, color: COLORS.textPrimary, textAlign: 'center', lineHeight: 25 },
  stateActions: { alignSelf: 'stretch', gap: 12, marginTop: 24 },
  scroll: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32 },

  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 18,
  },
  hero: { padding: 20, gap: 6 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  heroIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: COLORS.bgElevated, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontFamily: FONTS.heading, color: COLORS.textPrimary, fontSize: 24, letterSpacing: -0.4 },
  couple: { fontFamily: FONTS.bodySemiBold, color: COLORS.textPrimary, fontSize: 16, marginBottom: 4 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  chipText: { fontSize: 12.5, fontFamily: FONTS.bodySemiBold },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  meta: { flex: 1, color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 15, lineHeight: 21 },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  roleChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: COLORS.bgElevated },
  roleChipText: { fontSize: 12.5, fontFamily: FONTS.bodySemiBold, color: COLORS.textPrimary },
  heroButtons: { flexDirection: 'row', gap: 10, marginTop: 12 },
  heroButton: { flex: 1 },

  block: { marginTop: 28 },
  sectionTitle: { fontSize: 18, fontFamily: FONTS.headingMedium, color: COLORS.textPrimary, marginBottom: 12 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, borderRadius: 16, backgroundColor: COLORS.bgCard, marginTop: 12 },
  noticeText: { flex: 1, color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 14.5, lineHeight: 20 },

  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 72, paddingVertical: 14 },
  tile: { width: 40, height: 40, borderRadius: 12, backgroundColor: COLORS.bgElevated, alignItems: 'center', justifyContent: 'center' },
  linkTitle: { fontSize: 16, fontFamily: FONTS.bodySemiBold, color: COLORS.textPrimary },
  linkSub: { fontSize: 14, fontFamily: FONTS.body, color: COLORS.textSecondary, marginTop: 2 },

  listCard: { paddingVertical: 4 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.border },
  kvRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52 },
  kvLabel: { fontSize: 13.5, fontFamily: FONTS.body, color: COLORS.textSecondary },
  kvValue: { flexShrink: 1, textAlign: 'right', fontSize: 15, fontFamily: FONTS.bodyMedium, color: COLORS.textPrimary },

  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 },
  teamAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: COLORS.bgElevated, alignItems: 'center', justifyContent: 'center' },
  teamAvatarText: { color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold, fontSize: 15 },
  teamName: { color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold, fontSize: 15.5 },
  teamRole: { color: COLORS.textSecondary, fontFamily: FONTS.body, fontSize: 13.5, marginTop: 1 },

  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
  },
  bannerText: { fontSize: 13.5, fontFamily: FONTS.bodyMedium, flex: 1, minWidth: 180, lineHeight: 19 },
  bannerLink: { minHeight: 40, justifyContent: 'center' },
  bannerLinkText: { color: COLORS.accent, fontSize: 14, fontFamily: FONTS.bodySemiBold },

  footer: {
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: COLORS.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },

  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: COLORS.bgOverlay },
  modalSheet: { backgroundColor: COLORS.bgCard, paddingHorizontal: 24, paddingTop: 10, paddingBottom: 16, borderTopLeftRadius: 26, borderTopRightRadius: 26 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: COLORS.borderStrong, marginBottom: 16 },
  modalTitle: { fontSize: 24, fontFamily: FONTS.heading, color: COLORS.textPrimary, letterSpacing: -0.4 },
  modalSub: { fontSize: 15, fontFamily: FONTS.body, color: COLORS.textSecondary, lineHeight: 21, marginTop: 4, marginBottom: 20 },
  fieldLabel: { fontSize: 13.5, fontFamily: FONTS.bodyMedium, color: COLORS.textSecondary, marginBottom: 8 },
  input: { color: COLORS.textPrimary, fontFamily: FONTS.body, fontSize: 16, paddingHorizontal: 16, paddingVertical: 14, minHeight: 52, backgroundColor: COLORS.bgElevated, borderRadius: 14, marginBottom: 16 },
});
