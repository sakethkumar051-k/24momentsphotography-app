import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Modal,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Linking,
  AppState,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  doc,
  updateDoc,
  addDoc,
  collection,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
  arrayUnion,
  Timestamp,
} from 'firebase/firestore';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../../lib/firebase';
import { useAuth } from '../../../hooks/useAuth';
import { callFn } from '../../../lib/callFn';
import { advanceProgressAfterWork } from '../../../lib/work-progress';
import { StatusBadge, ScreenHeader, GoldButton, OutlineButton } from '../../../components/ui';
import ProgressStageControl from '../../../components/ProgressStageControl';
import {
  COLORS,
  FONTS,
  SERVICE_TYPE_LABELS,
  formatDate,
  formatTime,
  GPS_INTERVAL_MS,
  ASYNC_STORAGE_KEYS,
} from '../../../constants';
import type { BookingDocument, MessageDocument } from '../../../types';
import { log } from '@/lib/log';
import { crewStageOptions, parseWorkHours } from '../../../lib/workflow';
import {
  LOCATION_OFF_NOTICE,
  confirmStartWithActiveWork,
  findOtherActiveWork,
  openAppSettings,
  requestWorkLocation,
} from '../../../lib/crew-work-guard';

export default function JobDetailScreen() {
  const rawId = useLocalSearchParams<{ id?: string | string[] }>().id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const { userDoc } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [booking, setBooking] = useState<BookingDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [messagesError, setMessagesError] = useState(false);
  const [sessionError, setSessionError] = useState(false);
  const [retry, setRetry] = useState(0);
  const actionBusy = useRef(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [showWorkModal, setShowWorkModal] = useState(false);
  
  const [hoursWorked, setHoursWorked] = useState('0.0');
  const [workNotes, setWorkNotes] = useState('');
  
  const [messages, setMessages] = useState<MessageDocument[]>([]);
  const [messageText, setMessageText] = useState('');
  const [sendingMessage, setSendingMessage] = useState(false);
  
  const [workLogId, setWorkLogId] = useState<string | null>(null);
  const [locationOff, setLocationOff] = useState(false);
  const gpsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (!id) { setLoading(false); setLoadError('Booking unavailable.'); return; }
    setLoading(true);
    setLoadError(null);
    setBooking(null);
    let cancelled = false;
    const unsubscribe = onSnapshot(
      doc(db, 'bookings', id),
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setBooking({ id: snap.id, ...snap.data() } as BookingDocument);
        } else {
          setBooking(null);
          setLoadError('Booking not found. Ask the studio to check your assignment.');
        }
        setLoading(false);
      },
      (err) => {
        if (cancelled) return;
        log.warn('job listener error', err);
        setBooking(null);
        setLoadError('Could not load your job. Check your connection and try again.');
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [id, retry]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const q = query(
      collection(db, 'bookings', id, 'messages'),
      orderBy('sentAt', 'asc'),
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        if (cancelled) return;
        const msgs = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as MessageDocument),
        );
        setMessagesError(false);
        setMessages(msgs);
      },
      (err) => {
        if (!cancelled) { log.warn('messages listener error', err); setMessagesError(true); }
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [id, retry]);

  useEffect(() => {
    let cancelled = false;
    setWorkLogId(null);
    setSessionError(false);
    (async () => {
      if (!booking || !userDoc || booking.assignedPhotographerId !== userDoc.uid) return;
      const storedLogId = await AsyncStorage.getItem(ASYNC_STORAGE_KEYS.activeWorkLogId);
      const storedBookingId = await AsyncStorage.getItem(ASYNC_STORAGE_KEYS.activeBookingId);
      if (booking.status === 'completed' && storedBookingId === id) {
        await AsyncStorage.multiRemove([ASYNC_STORAGE_KEYS.activeWorkLogId, ASYNC_STORAGE_KEYS.activeBookingId]);
        if (!cancelled) { setWorkLogId(null); setShowWorkModal(false); }
        return;
      }
      if (booking.status !== 'in_progress') return;
      // Another job's pointer only blocks recovery while that job is really running.
      const otherActive = storedLogId && storedBookingId !== id
        ? await findOtherActiveWork(id!, userDoc.uid)
        : null;
      if (otherActive || cancelled) return;
      const ownLogId = storedBookingId === id ? storedLogId : null;
      const recovered = ownLogId || (await callFn<{ workLogId: string }>('updateBooking', { bookingId: booking.id, updates: { status: 'in_progress' } })).workLogId;
      if (!recovered || cancelled) return;
      await AsyncStorage.multiSet([[ASYNC_STORAGE_KEYS.activeWorkLogId, recovered], [ASYNC_STORAGE_KEYS.activeBookingId, booking.id]]);
      if (cancelled) return;
      setWorkLogId(recovered);
      const permission = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (cancelled) return;
      const granted = permission?.status === 'granted';
      setLocationOff(!granted);
      if (granted) startGpsTracking(recovered);
    })().catch(error => { if (!cancelled) { log.warn('Could not restore work session', error); setSessionError(true); } });
    return () => { cancelled = true; stopGpsTracking(); };
  }, [id, booking?.status, booking?.assignedPhotographerId, userDoc?.uid, retry]);

  const gpsFailuresRef = useRef(0);
  const MAX_GPS_FAILURES = 5;

  const stopGpsTracking = useCallback(() => {
    if (gpsIntervalRef.current) {
      clearInterval(gpsIntervalRef.current);
      gpsIntervalRef.current = null;
    }
  }, []);

  const startGpsTracking = useCallback(
    (logId: string) => {
      if (gpsIntervalRef.current) clearInterval(gpsIntervalRef.current);
      gpsFailuresRef.current = 0;
      gpsIntervalRef.current = setInterval(async () => {
        try {
          const location = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          await updateDoc(doc(db, 'workLogs', logId), {
            gpsLog: arrayUnion({
              lat: location.coords.latitude,
              lng: location.coords.longitude,
              timestamp: Timestamp.now(),
            }),
          });
          gpsFailuresRef.current = 0;
        } catch (err) {
          gpsFailuresRef.current += 1;
          if (gpsFailuresRef.current >= MAX_GPS_FAILURES) {
            log.warn('Stopping GPS after repeated failures', err);
            stopGpsTracking();
          }
        }
      }, GPS_INTERVAL_MS);
    },
    [stopGpsTracking],
  );

  // Coming back from Settings with location now allowed resumes arrival tracking.
  useEffect(() => {
    if (!locationOff || !workLogId) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void Location.getForegroundPermissionsAsync().then((permission) => {
        if (permission.status !== 'granted') return;
        setLocationOff(false);
        startGpsTracking(workLogId);
      }).catch(() => {});
    });
    return () => sub.remove();
  }, [locationOff, workLogId, startGpsTracking]);

  const handleStartJob = async () => {
    if (!booking || !userDoc || actionBusy.current) return;
    actionBusy.current = true;
    setActionLoading(true);
    try {
      // The active-log keys are singletons — starting a second job would
      // overwrite this one's pointer. Stale pointers are cleared automatically.
      const otherActive = await findOtherActiveWork(booking.id, userDoc.uid);
      if (otherActive && !(await confirmStartWithActiveWork(otherActive, href => router.push(href as never)))) return;
      // Location confirms arrival but never blocks the shoot from starting.
      const granted = await requestWorkLocation();
      const result = await callFn<{ workLogId: string }>('updateBooking', { bookingId: booking.id, updates: { status: 'in_progress' } });
      if (!result.workLogId) throw new Error('No work session returned');
      void advanceProgressAfterWork({ kind: 'booking', bookingId: booking.id }, booking.progress?.stage, 'start', booking.status);
      await AsyncStorage.multiSet([[ASYNC_STORAGE_KEYS.activeWorkLogId, result.workLogId], [ASYNC_STORAGE_KEYS.activeBookingId, booking.id]]);
      setWorkLogId(result.workLogId);
      setLocationOff(!granted);
      if (granted) startGpsTracking(result.workLogId);
    } catch {
      Alert.alert('Error', 'Failed to start the job.');
    } finally {
      actionBusy.current = false;
      setActionLoading(false);
    }
  };

  const submitWorkHours = async () => {
    if (actionBusy.current) return;
    const hours = parseWorkHours(hoursWorked);
    if (hours === null) {
      Alert.alert('Check the hours', 'Enter hours between 0.5 and 24.');
      return;
    }
    if (!booking) return;
    if (!workLogId) {
      // Never fail silently — an orphaned session must be visible.
      Alert.alert(
        'No active work session',
        'No work session was found for this booking on this device. Please contact the studio to reconcile your hours.',
      );
      return;
    }

    actionBusy.current = true;
    setActionLoading(true);
    try {
      stopGpsTracking();
      await callFn('updateBooking', {
        bookingId: booking.id, updates: { status: 'completed' },
        workLog: { id: workLogId, hoursWorked: hours, notes: workNotes.trim() },
      });
      void advanceProgressAfterWork({ kind: 'booking', bookingId: booking.id }, booking.progress?.stage, 'complete', booking.status);
      await AsyncStorage.removeItem(ASYNC_STORAGE_KEYS.activeWorkLogId);
      await AsyncStorage.removeItem(ASYNC_STORAGE_KEYS.activeBookingId);
      setWorkLogId(null);
      setShowWorkModal(false);
      setHoursWorked('0.0');
      setWorkNotes('');
    } catch {
      if (workLogId && !locationOff) startGpsTracking(workLogId);
      Alert.alert('Error', 'Failed to submit work hours.');
    } finally {
      actionBusy.current = false;
      setActionLoading(false);
    }
  };

  const adjustHours = (delta: number) => {
    const current = parseFloat(hoursWorked) || 0;
    const nextVal = Math.max(0, Math.min(24, current + delta));
    setHoursWorked(nextVal.toFixed(1));
  };

  const sendMessage = async () => {
    if (!messageText.trim() || !booking || !userDoc || sendingMessage) return;
    const msg = messageText.trim();
    setSendingMessage(true);
    try {
      await callFn('sendStudioMessage', {
        parentType: 'booking',
        parentId: booking.id,
        text: msg,
      });
      setMessageText(current => current.trim() === msg ? '' : current);
      setTimeout(
        () => scrollViewRef.current?.scrollToEnd({ animated: true }),
        200,
      );
    } catch {
      Alert.alert('Error', 'Failed to send message.');
    } finally {
      setSendingMessage(false);
    }
  };

  const openMaps = () => {
    if (!booking) return;
    if (booking.eventLocationCoords) {
      const url = Platform.select({
        ios: `maps://app?daddr=${booking.eventLocationCoords.lat},${booking.eventLocationCoords.lng}`,
        android: `google.navigation:q=${booking.eventLocationCoords.lat},${booking.eventLocationCoords.lng}`,
      });
      if (url) void Linking.openURL(url).catch(() => Alert.alert('Could not open maps', booking.eventLocation));
    } else {
      void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(booking.eventLocation)}`).catch(() => Alert.alert('Could not open maps', booking.eventLocation));
    }
  };

  if (loading) return (
    <SafeAreaView style={styles.centerContainer}>
      <ActivityIndicator size="large" color={COLORS.accent} />
    </SafeAreaView>
  );
  if (!booking || loadError) return (
    <SafeAreaView style={styles.centerContainer}>
      <View style={styles.stateIcon}><Ionicons name="cloud-offline-outline" size={26} color={COLORS.textSecondary} /></View>
      <Text style={styles.errorTitle} maxFontSizeMultiplier={1.35}>{loadError || 'Booking unavailable.'}</Text>
      <View style={styles.errorActions}>
        <GoldButton title="Try again" onPress={() => setRetry(value => value + 1)} />
        <OutlineButton title="Go back" onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );

  const eventDate = booking.eventDate?.toDate?.() ?? null;
  const stageOptions = crewStageOptions(booking.status);
  const serviceLabel = SERVICE_TYPE_LABELS[booking.serviceType] ??
    String(booking.serviceType ?? 'Shoot').replace(/_/g, ' ');
  const callCustomer = () => {
    void Linking.openURL(`tel:${booking.customerPhone}`).catch(() => Alert.alert('Could not open phone', booking.customerPhone));
  };
  const primaryAction = booking.status === 'confirmed'
    ? <GoldButton title="Start job" icon="play" onPress={handleStartJob} loading={actionLoading} size="lg" />
    : booking.status === 'in_progress'
      ? <GoldButton title="Complete & log hours" icon="checkmark" onPress={() => setShowWorkModal(true)} disabled={actionLoading} size="lg" />
      : null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScreenHeader title="Job" onBack={() => router.back()} />

        {workLogId && booking.status === 'in_progress' && locationOff && (
          <View style={[styles.banner, styles.bannerWarn]}>
            <Ionicons name="location-outline" size={16} color={COLORS.warning} />
            <Text style={[styles.bannerText, { color: COLORS.warning }]} maxFontSizeMultiplier={1.35}>{LOCATION_OFF_NOTICE}</Text>
            <TouchableOpacity onPress={openAppSettings} accessibilityRole="button" hitSlop={12} style={styles.bannerLink}>
              <Text style={styles.bannerLinkText} maxFontSizeMultiplier={1.35}>Open Settings</Text>
            </TouchableOpacity>
          </View>
        )}
        {workLogId && booking.status === 'in_progress' && !locationOff && (
          <View style={[styles.banner, styles.bannerOk]}>
            <Ionicons name="navigate" size={14} color={COLORS.success} />
            <Text style={[styles.bannerText, { color: COLORS.success }]} maxFontSizeMultiplier={1.35}>
              Location tracking active for this job
            </Text>
          </View>
        )}

        {(sessionError || messagesError) && (
          <View style={[styles.banner, styles.bannerError]}>
            <Text style={[styles.bannerText, { color: COLORS.error }]} maxFontSizeMultiplier={1.35}>{sessionError ? 'Could not restore your work session. ' : ''}{messagesError ? 'Could not load messages.' : ''}</Text>
            <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} style={{ alignSelf: 'stretch', marginTop: 8 }} />
          </View>
        )}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} ref={scrollViewRef} keyboardShouldPersistTaps="handled">
          {/* Hero: what, when, where */}
          <View style={[styles.card, styles.heroCard]}>
            <View style={styles.heroTop}>
              <Text style={styles.heroTitle} accessibilityRole="header" maxFontSizeMultiplier={1.35}>{serviceLabel}</Text>
              <StatusBadge status={booking.status} />
            </View>
            {booking.customerName ? <Text style={styles.heroPerson} maxFontSizeMultiplier={1.35}>{booking.customerName}</Text> : null}
            <View style={styles.heroLine}>
              <Ionicons name="time-outline" size={17} color={COLORS.textSecondary} />
              <Text style={styles.heroLineText} maxFontSizeMultiplier={1.35}>{eventDate ? `${formatDate(eventDate)} at ${formatTime(eventDate)}` : 'Date not set'}</Text>
            </View>
            {booking.eventLocation ? (
              <View style={styles.heroLine}>
                <Ionicons name="location-outline" size={17} color={COLORS.textSecondary} />
                <Text style={styles.heroLineText} maxFontSizeMultiplier={1.35}>{booking.eventLocation}</Text>
              </View>
            ) : null}
            {(booking.eventLocation || booking.customerPhone) ? (
              <View style={styles.heroButtons}>
                {booking.eventLocation ? (
                  <OutlineButton title="Directions" icon="navigate-outline" onPress={openMaps} style={styles.heroButton} />
                ) : null}
                {booking.customerPhone ? (
                  <OutlineButton title="Call" icon="call-outline" onPress={callCustomer} style={styles.heroButton} />
                ) : null}
              </View>
            ) : null}
          </View>

          {(booking.status === 'completed' || booking.status === 'delivered') && (
            <View style={[styles.notice, { backgroundColor: COLORS.successBg }]}>
              <Ionicons name="checkmark-circle" size={22} color={COLORS.success} />
              <Text style={[styles.noticeText, { color: COLORS.success }]} maxFontSizeMultiplier={1.35}>Job completed and hours logged</Text>
            </View>
          )}
          {booking.status === 'pending' && (
            <View style={[styles.notice, { backgroundColor: COLORS.bgCard }]}>
              <Ionicons name="hourglass-outline" size={20} color={COLORS.textSecondary} />
              <Text style={styles.noticeText} maxFontSizeMultiplier={1.35}>The studio hasn’t confirmed this booking yet.</Text>
            </View>
          )}

          {stageOptions.length > 0 && (
            <View style={styles.block}>
              <ProgressStageControl
                progress={booking.progress}
                target={{ kind: 'booking', bookingId: booking.id }}
                allowedStages={stageOptions}
                hint={booking.status === 'completed'
                  ? 'Record the data hand-off here. Editing and delivery are updated by the studio.'
                  : 'Use “Complete & log hours” when the shoot is finished so your hours are logged.'}
              />
            </View>
          )}

          {booking.notes ? (
            <View style={styles.block}>
              <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={1.35}>Customer notes</Text>
              <View style={styles.card}>
                <Text style={styles.notesText} maxFontSizeMultiplier={1.35}>{booking.notes}</Text>
              </View>
            </View>
          ) : null}

          <View style={styles.block}>
            <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={1.35}>Studio chat</Text>
            <View style={styles.card}>
              <View style={styles.chatArea}>
                {messages.length === 0 ? (
                  <Text style={styles.emptyChat} maxFontSizeMultiplier={1.35}>No messages yet. Questions about this job go to the studio here.</Text>
                ) : (
                  messages.map((msg) => {
                    const isMe = !!userDoc?.uid && msg.senderId === userDoc.uid;
                    return (
                      <View key={msg.id} style={[styles.chatBubble, isMe ? styles.myBubble : styles.adminBubble]}>
                        <Text style={styles.chatText} maxFontSizeMultiplier={1.35}>{msg.text}</Text>
                        <Text style={styles.chatTime} maxFontSizeMultiplier={1.2}>{msg.sentAt?.toDate ? formatTime(msg.sentAt.toDate()) : ''}</Text>
                      </View>
                    );
                  })
                )}
              </View>

              <View style={styles.chatInputRow}>
                <TextInput
                  style={styles.chatInput}
                  placeholder="Message the studio"
                  placeholderTextColor={COLORS.textTertiary}
                  value={messageText}
                  maxLength={2000}
                  onChangeText={setMessageText}
                  multiline
                  accessibilityLabel="Message the studio"
                  maxFontSizeMultiplier={1.35}
                />
                <TouchableOpacity
                  style={[styles.chatSendBtn, !messageText.trim() && styles.chatSendDisabled]}
                  onPress={sendMessage}
                  disabled={!messageText.trim() || sendingMessage}
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                >
                  {sendingMessage ? <ActivityIndicator size="small" color={COLORS.bg} /> : <Ionicons name="arrow-up" size={20} color={messageText.trim() ? COLORS.bg : COLORS.textTertiary} />}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </ScrollView>

        {primaryAction ? <View style={styles.footer}>{primaryAction}</View> : null}

        <Modal visible={showWorkModal} animationType="slide" transparent onRequestClose={() => { if (!actionLoading) setShowWorkModal(false); }}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <View style={styles.grabber} />
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) }}>
              <Text style={styles.modalTitle} accessibilityRole="header" maxFontSizeMultiplier={1.35}>Complete job</Text>
              <Text style={styles.modalSubtitle} maxFontSizeMultiplier={1.35}>How many hours did you work on this job?</Text>

              <View style={styles.hoursControls}>
                <TouchableOpacity style={styles.hourBtn} onPress={() => adjustHours(-0.5)} accessibilityRole="button" accessibilityLabel="Half an hour less">
                  <Ionicons name="remove" size={28} color={COLORS.textPrimary} />
                </TouchableOpacity>
                <TextInput
                  style={styles.hourDisplay}
                  value={hoursWorked}
                  onChangeText={setHoursWorked}
                  keyboardType="decimal-pad"
                  maxLength={4}
                  accessibilityLabel="Hours worked"
                  maxFontSizeMultiplier={1.2}
                />
                <TouchableOpacity style={styles.hourBtn} onPress={() => adjustHours(0.5)} accessibilityRole="button" accessibilityLabel="Half an hour more">
                  <Ionicons name="add" size={28} color={COLORS.textPrimary} />
                </TouchableOpacity>
              </View>

              <Text style={styles.hoursLabel} maxFontSizeMultiplier={1.35}>Hours worked</Text>

              <Text style={styles.fieldLabel} maxFontSizeMultiplier={1.35}>Notes (optional)</Text>
              <TextInput
                style={styles.workNotesInput}
                placeholder="Anything the studio should know"
                placeholderTextColor={COLORS.textTertiary}
                multiline
                numberOfLines={3}
                value={workNotes}
                onChangeText={setWorkNotes}
                accessibilityLabel="Completion notes"
                maxFontSizeMultiplier={1.35}
              />

              <View style={{ gap: 12, marginTop: 24 }}>
                <GoldButton title="Complete job" onPress={submitWorkHours} loading={actionLoading} size="lg" />
                <OutlineButton title="Cancel" disabled={actionLoading} onPress={() => setShowWorkModal(false)} />
              </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>

      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  centerContainer: { flex: 1, backgroundColor: COLORS.bg, justifyContent: 'center', alignItems: 'center', padding: 24 },
  stateIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: COLORS.bgElevated, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  errorTitle: { fontSize: 18, fontFamily: FONTS.headingMedium, color: COLORS.textPrimary, textAlign: 'center', lineHeight: 25 },
  errorActions: { alignSelf: 'stretch', gap: 12, marginTop: 24 },
  scrollContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32 },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 18,
  },
  heroCard: { gap: 8, padding: 20 },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  heroTitle: { flex: 1, fontSize: 24, fontFamily: FONTS.heading, color: COLORS.textPrimary, letterSpacing: -0.4 },
  heroPerson: { fontSize: 16, fontFamily: FONTS.bodySemiBold, color: COLORS.textPrimary, marginBottom: 4 },
  heroLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  heroLineText: { flex: 1, fontSize: 15, fontFamily: FONTS.body, color: COLORS.textSecondary, lineHeight: 21 },
  heroButtons: { flexDirection: 'row', gap: 10, marginTop: 10 },
  heroButton: { flex: 1 },
  block: { marginTop: 28 },
  sectionTitle: { fontSize: 18, fontFamily: FONTS.headingMedium, color: COLORS.textPrimary, marginBottom: 12 },
  notesText: { fontSize: 15.5, fontFamily: FONTS.body, color: COLORS.textPrimary, lineHeight: 22 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, marginTop: 12 },
  noticeText: { flex: 1, fontSize: 15, fontFamily: FONTS.bodySemiBold, color: COLORS.textSecondary },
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
  bannerOk: { backgroundColor: COLORS.successBg },
  bannerWarn: { backgroundColor: COLORS.warningBg },
  bannerError: { backgroundColor: COLORS.errorBg },
  bannerText: { fontSize: 13.5, fontFamily: FONTS.bodyMedium, flex: 1, minWidth: 180, lineHeight: 19 },
  bannerLink: { minHeight: 40, justifyContent: 'center' },
  bannerLinkText: { color: COLORS.accent, fontSize: 14, fontFamily: FONTS.bodySemiBold },
  chatArea: { marginBottom: 14, minHeight: 60 },
  emptyChat: { fontSize: 14, fontFamily: FONTS.body, color: COLORS.textSecondary, textAlign: 'center', marginVertical: 12, lineHeight: 20 },
  chatBubble: { maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, marginBottom: 8 },
  myBubble: { backgroundColor: COLORS.accentBg, alignSelf: 'flex-end', borderBottomRightRadius: 6 },
  adminBubble: { backgroundColor: COLORS.bgElevated, alignSelf: 'flex-start', borderBottomLeftRadius: 6 },
  chatText: { fontSize: 15.5, fontFamily: FONTS.body, color: COLORS.textPrimary, lineHeight: 21 },
  chatTime: { fontSize: 12, fontFamily: FONTS.body, color: COLORS.textTertiary, marginTop: 4, alignSelf: 'flex-end' },
  chatInputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  chatInput: { flex: 1, backgroundColor: COLORS.bgElevated, borderRadius: 24, paddingHorizontal: 18, paddingTop: 13, paddingBottom: 13, minHeight: 48, fontSize: 15.5, fontFamily: FONTS.body, color: COLORS.textPrimary, maxHeight: 120 },
  chatSendBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.accent, justifyContent: 'center', alignItems: 'center' },
  chatSendDisabled: { backgroundColor: COLORS.bgElevated },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: COLORS.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  modalOverlay: { flex: 1, backgroundColor: COLORS.bgOverlay, justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: COLORS.bgCard, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 24, paddingTop: 10, maxHeight: '90%' },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: COLORS.borderStrong, marginBottom: 16 },
  modalTitle: { fontSize: 24, fontFamily: FONTS.heading, color: COLORS.textPrimary, letterSpacing: -0.4 },
  modalSubtitle: { fontSize: 15, fontFamily: FONTS.body, color: COLORS.textSecondary, marginTop: 4, marginBottom: 24 },
  hoursControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20, marginBottom: 4 },
  hourBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: COLORS.bgElevated, justifyContent: 'center', alignItems: 'center' },
  hourDisplay: { fontSize: 48, fontFamily: FONTS.heading, color: COLORS.textPrimary, minWidth: 110, textAlign: 'center', padding: 0 },
  hoursLabel: { fontSize: 14, fontFamily: FONTS.bodyMedium, color: COLORS.textSecondary, textAlign: 'center', marginBottom: 24 },
  fieldLabel: { fontSize: 13.5, fontFamily: FONTS.bodyMedium, color: COLORS.textSecondary, marginBottom: 8 },
  workNotesInput: { backgroundColor: COLORS.bgElevated, borderRadius: 14, padding: 16, fontSize: 16, fontFamily: FONTS.body, color: COLORS.textPrimary, minHeight: 96, textAlignVertical: 'top' },
});
