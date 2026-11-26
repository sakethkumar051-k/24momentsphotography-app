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
      Alert.alert('Invalid Hours', 'Please enter hours between 0.5 and 24.');
      return;
    }
    if (!booking) return;
    if (!workLogId) {
      // Never fail silently — an orphaned session must be visible.
      Alert.alert(
        'No Active Session',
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
      <Text style={styles.errorTitle}>{loadError || 'Booking unavailable.'}</Text>
      <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} style={{ marginTop: 20 }} />
      <OutlineButton title="Go Back" onPress={() => router.back()} style={{ marginTop: 20 }} />
    </SafeAreaView>
  );

  const eventDate = booking.eventDate?.toDate?.() ?? null;
  const stageOptions = crewStageOptions(booking.status);

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScreenHeader title="Job Details" onBack={() => router.back()} />

        {workLogId && booking.status === 'in_progress' && locationOff && (
          <View style={styles.locationOffBanner}>
            <Ionicons name="location-outline" size={14} color="#F59E0B" />
            <Text style={styles.locationOffText}>{LOCATION_OFF_NOTICE}</Text>
            <TouchableOpacity onPress={openAppSettings} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.locationOffLink}>Open Settings</Text>
            </TouchableOpacity>
          </View>
        )}
        {workLogId && booking.status === 'in_progress' && !locationOff && (
          <View style={styles.gpsBanner}>
            <Ionicons name="navigate" size={12} color="#10B981" />
            <Text style={styles.gpsBannerText}>
              Location tracking active for this job
            </Text>
          </View>
        )}

        {(sessionError || messagesError) && <View style={{ padding: 16 }}><Text style={{ color: COLORS.error }}>{sessionError ? 'Could not restore your work session. ' : ''}{messagesError ? 'Could not load messages.' : ''}</Text><OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} /></View>}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} ref={scrollViewRef}>
          <View style={styles.section}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Text style={styles.jobType}>
                {SERVICE_TYPE_LABELS[booking.serviceType] ??
                  String(booking.serviceType ?? 'Shoot').replace(/_/g, ' ')}
              </Text>
              <StatusBadge status={booking.status} />
            </View>

            <View style={styles.infoRow}>
               <Ionicons name="person-outline" size={18} color={COLORS.accent} />
               <View style={styles.infoContent}>
                 <Text style={styles.infoLabel}>CUSTOMER</Text>
                 <Text style={styles.infoValue}>{booking.customerName}</Text>
               </View>
               {booking.customerPhone ? (
                 <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Call ${booking.customerName}`} onPress={() => { void Linking.openURL(`tel:${booking.customerPhone}`).catch(() => Alert.alert('Could not open phone', booking.customerPhone)); }} style={styles.callCircle}>
                   <Ionicons name="call" size={18} color="#10B981" />
                 </TouchableOpacity>
               ) : null}
            </View>
            
            <View style={styles.infoRow}>
               <Ionicons name="calendar-outline" size={18} color={COLORS.accent} />
               <View style={styles.infoContent}>
                 <Text style={styles.infoLabel}>DATE & TIME</Text>
                 <Text style={styles.infoValue}>{eventDate ? `${formatDate(eventDate)} at ${formatTime(eventDate)}` : 'Date not set'}</Text>
               </View>
            </View>

            <TouchableOpacity style={[styles.infoRow, { borderBottomWidth: 0 }]} onPress={openMaps} activeOpacity={0.7}>
               <Ionicons name="location-outline" size={18} color={COLORS.accent} />
               <View style={styles.infoContent}>
                 <Text style={styles.infoLabel}>LOCATION</Text>
                 <Text style={[styles.infoValue, { color: COLORS.accent }]}>{booking.eventLocation}</Text>
               </View>
            </TouchableOpacity>

            {booking.notes ? (
              <View style={styles.notesBox}>
                <Text style={styles.notesLabel}>CLIENT NOTES</Text>
                <Text style={styles.notesText}>{booking.notes}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>What to do next</Text>
            {booking.status === 'confirmed' && (
              <GoldButton 
                title="Start Job" 
                icon="play" 
                onPress={handleStartJob} 
                loading={actionLoading} 
              />
            )}
            {booking.status === 'in_progress' && (
              <OutlineButton
                title="Complete Job"
                onPress={() => setShowWorkModal(true)}
                icon="checkmark"
                style={{ borderColor: '#10B981' }}
                textStyle={{ color: '#10B981' }}
                iconColor="#10B981"
                disabled={actionLoading}
              />
            )}
            {(booking.status === 'completed' || booking.status === 'delivered') && (
              <View style={styles.completedNotice}>
                <Ionicons name="checkmark-circle" size={24} color="#10B981" />
                <Text style={styles.completedNoticeText}>Job completed and hours logged</Text>
              </View>
            )}
            {booking.status === 'pending' && (
              <Text style={styles.emptyChat}>The studio hasn’t confirmed this booking yet.</Text>
            )}
          </View>

          {stageOptions.length > 0 && (
            <View style={{ marginBottom: 16 }}>
              <ProgressStageControl
                progress={booking.progress}
                target={{ kind: 'booking', bookingId: booking.id }}
                allowedStages={stageOptions}
                hint={booking.status === 'completed'
                  ? 'Record the data hand-off here. Editing and delivery are updated by the studio.'
                  : 'Use “Complete Job” when the shoot is finished so your hours are logged.'}
              />
            </View>
          )}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Studio Chat</Text>
            <View style={styles.chatArea}>
              {messages.length === 0 ? (
                <Text style={styles.emptyChat}>No messages yet.</Text>
              ) : (
                messages.map((msg) => {
                  const isMe = !!userDoc?.uid && msg.senderId === userDoc.uid;
                  return (
                    <View key={msg.id} style={[styles.chatBubble, isMe ? styles.myBubble : styles.adminBubble]}>
                      <Text style={[styles.chatText, isMe ? { color: COLORS.accent } : { color: '#FFF' }]}>{msg.text}</Text>
                      <Text style={styles.chatTime}>{msg.sentAt?.toDate ? formatTime(msg.sentAt.toDate()) : ''}</Text>
                    </View>
                  );
                })
              )}
            </View>
            
            <View style={styles.chatInputRow}>
              <TextInput
                style={styles.chatInput}
                placeholder="Type a message..."
                placeholderTextColor="#8A8A9A"
                value={messageText}
                maxLength={2000}
                onChangeText={setMessageText}
                multiline
              />
              <TouchableOpacity
                style={[styles.chatSendBtn, !messageText.trim() && { opacity: 0.5 }]}
                onPress={sendMessage}
                disabled={!messageText.trim() || sendingMessage}
              >
                {sendingMessage ? <ActivityIndicator size="small" color="#0A0A0F" /> : <Ionicons name="send" size={16} color="#0A0A0F" />}
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>

        <Modal visible={showWorkModal} animationType="slide" transparent onRequestClose={() => { if (!actionLoading) setShowWorkModal(false); }}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) }}>
              <Text style={styles.modalTitle}>Complete Job</Text>
              <Text style={styles.modalSubtitle}>Verify hours worked for payroll context</Text>

              <View style={styles.hoursControls}>
                <TouchableOpacity style={styles.hourBtn} onPress={() => adjustHours(-0.5)}>
                  <Ionicons name="remove" size={32} color={COLORS.accent} />
                </TouchableOpacity>
                <TextInput 
                  style={styles.hourDisplay} 
                  value={hoursWorked} 
                  onChangeText={setHoursWorked}
                  keyboardType="decimal-pad"
                  maxLength={4}
                />
                <TouchableOpacity style={styles.hourBtn} onPress={() => adjustHours(0.5)}>
                  <Ionicons name="add" size={32} color={COLORS.accent} />
                </TouchableOpacity>
              </View>

              <Text style={styles.hoursLabel}>HOURS WORKED</Text>

              <TextInput
                style={styles.workNotesInput}
                placeholder="Private completion notes... (optional)"
                placeholderTextColor="#8A8A9A"
                multiline
                numberOfLines={3}
                value={workNotes}
                onChangeText={setWorkNotes}
              />
              
              <View style={{ gap: 12, marginTop: 24 }}>
                <GoldButton title="Submit & Complete Job" onPress={submitWorkHours} loading={actionLoading} />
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
  centerContainer: { flex: 1, backgroundColor: COLORS.bg, justifyContent: 'center', alignItems: 'center' },
  errorTitle: { fontSize: 18, fontFamily: FONTS.headingMedium, color: COLORS.textPrimary },
  scrollContent: { padding: 20, paddingBottom: 40 },
  section: {
    backgroundColor: '#12121A',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2A2A3A',
    padding: 20,
    marginBottom: 16,
  },
  sectionTitle: { fontSize: 13, fontFamily: FONTS.bodyMedium, color: '#8A8A9A', letterSpacing: 1, marginBottom: 16, textTransform: 'uppercase' },
  jobType: { fontSize: 18, fontFamily: FONTS.headingMedium, color: COLORS.textPrimary },
  infoRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#2A2A3A', gap: 12 },
  infoContent: { flex: 1 },
  infoLabel: { fontSize: 10, fontFamily: FONTS.bodyMedium, color: '#8A8A9A', letterSpacing: 1, marginBottom: 2 },
  infoValue: { fontSize: 15, fontFamily: FONTS.body, color: COLORS.textPrimary },
  callCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(16,185,129,0.15)', justifyContent: 'center', alignItems: 'center' },
  notesBox: { marginTop: 12, padding: 12, backgroundColor: '#1A1A26', borderRadius: 8 },
  notesLabel: { fontSize: 10, fontFamily: FONTS.headingMedium, color: COLORS.accent, letterSpacing: 0.5, marginBottom: 4 },
  notesText: { fontSize: 14, fontFamily: FONTS.body, color: COLORS.textSecondary, fontStyle: 'italic' },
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
  gpsBannerText: { color: '#10B981', fontSize: 11, fontFamily: FONTS.bodyMedium },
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
  completedNotice: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16,185,129,0.1)', padding: 16, borderRadius: 12, gap: 12 },
  completedNoticeText: { fontSize: 15, fontFamily: FONTS.headingMedium, color: '#10B981' },
  chatArea: { marginBottom: 16, minHeight: 120 },
  emptyChat: { fontSize: 14, fontFamily: FONTS.body, color: '#8A8A9A', fontStyle: 'italic', textAlign: 'center', marginTop: 20 },
  chatBubble: { maxWidth: '80%', padding: 12, borderRadius: 16, marginBottom: 12 },
  myBubble: { backgroundColor: 'rgba(201,168,76,0.15)', alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  adminBubble: { backgroundColor: '#1A1A26', alignSelf: 'flex-start', borderBottomLeftRadius: 4 },
  chatText: { fontSize: 14, fontFamily: FONTS.body },
  chatTime: { fontSize: 10, fontFamily: FONTS.body, color: '#4A4A5A', marginTop: 6, alignSelf: 'flex-end' },
  chatInputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  chatInput: { flex: 1, backgroundColor: '#0A0A0F', borderWidth: 1, borderColor: '#2A2A3A', borderRadius: 20, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 14, fontFamily: FONTS.body, color: COLORS.textPrimary, maxHeight: 100 },
  chatSendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.accent, justifyContent: 'center', alignItems: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#12121A', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 24, paddingTop: 24, maxHeight: '90%' },
  modalTitle: { fontSize: 24, fontFamily: FONTS.heading, color: COLORS.textPrimary, textAlign: 'center' },
  modalSubtitle: { fontSize: 14, fontFamily: FONTS.body, color: '#8A8A9A', textAlign: 'center', marginTop: 4, marginBottom: 24 },
  hoursControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, marginBottom: 8 },
  hourBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(201,168,76,0.15)', justifyContent: 'center', alignItems: 'center' },
  hourDisplay: { fontSize: 48, fontFamily: FONTS.heading, color: COLORS.accent, minWidth: 100, textAlign: 'center', padding: 0 },
  hoursLabel: { fontSize: 11, fontFamily: FONTS.bodyMedium, color: '#8A8A9A', letterSpacing: 1, textAlign: 'center', marginBottom: 24 },
  workNotesInput: { backgroundColor: '#1A1A26', borderRadius: 12, padding: 16, fontSize: 15, fontFamily: FONTS.body, color: COLORS.textPrimary, minHeight: 80, textAlignVertical: 'top' },
});
