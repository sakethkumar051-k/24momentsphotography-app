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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  doc,
  updateDoc,
  onSnapshot,
  addDoc,
  collection,
  serverTimestamp,
  Timestamp,
  arrayUnion,
  getDoc,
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
  WeddingDocument,
  WeddingEventDocument,
} from '../../../../../types';
import { log } from '@/lib/log';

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

  const [wedding, setWedding] = useState<WeddingDocument | null>(null);
  const [event, setEvent] = useState<WeddingEventDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [workLogId, setWorkLogId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const gpsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const gpsFailuresRef = useRef(0);
  const MAX_GPS_FAILURES = 5;

  // Load wedding (for couple names etc.)
  useEffect(() => {
    if (!weddingId) return;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'weddings', weddingId));
        if (cancelled) return;
        if (snap.exists()) {
          setWedding({ id: snap.id, ...snap.data() } as WeddingDocument);
        }
      } catch (err) {
        log.warn('load wedding failed', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [weddingId]);

  // Realtime event listener
  useEffect(() => {
    if (!weddingId || !eventId) return;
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
        }
        setLoading(false);
      },
      (err) => {
        if (cancelled) return;
        log.warn('event listener error', err);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [weddingId, eventId]);

  // Resume GPS if there's a stored active work log for this event
  useEffect(() => {
    if (!eventId) return;
    (async () => {
      const storedLogId = await AsyncStorage.getItem(
        ASYNC_STORAGE_KEYS.activeWorkLogId,
      );
      const storedBookingId = await AsyncStorage.getItem(
        ASYNC_STORAGE_KEYS.activeBookingId,
      );
      if (storedLogId && storedBookingId === `${weddingId}:${eventId}`) {
        setWorkLogId(storedLogId);
        startGps(storedLogId);
      }
    })();
    return () => stopGps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, weddingId]);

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

  async function startJob() {
    if (!event || !userDoc) return;
    setActionLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Location required',
          'Enable location to start this event',
        );
        setActionLoading(false);
        return;
      }
      // The active-log keys are singletons — starting a second job would
      // overwrite this one's pointer and orphan its work log.
      const existingLogId = await AsyncStorage.getItem(
        ASYNC_STORAGE_KEYS.activeWorkLogId,
      );
      if (existingLogId) {
        Alert.alert(
          'Active Job In Progress',
          'You have another job running. Complete it before starting this one.',
        );
        setActionLoading(false);
        return;
      }
      const logRef = await addDoc(collection(db, 'workLogs'), {
        // Canonical wedding-event attribution (mirrors upsertWorkAssignment);
        // never stuff the event id into bookingId.
        parentType: 'weddingEvent',
        parentId: `${weddingId}__${eventId}`,
        weddingId,
        weddingEventId: eventId,
        photographerId: userDoc.uid,
        hoursWorked: 0,
        gpsLog: [],
        notes: '',
        submittedAt: null,
      });
      await AsyncStorage.setItem(
        ASYNC_STORAGE_KEYS.activeWorkLogId,
        logRef.id,
      );
      await AsyncStorage.setItem(
        ASYNC_STORAGE_KEYS.activeBookingId,
        `${weddingId}:${eventId}`,
      );
      setWorkLogId(logRef.id);
      await updateDoc(doc(db, 'weddings', weddingId!, 'events', eventId!), {
        status: 'in_progress',
        updatedAt: serverTimestamp(),
      });
      startGps(logRef.id);
    } catch (err) {
      log.warn('start job failed', err);
      Alert.alert('Error', 'Could not start the event.');
    } finally {
      setActionLoading(false);
    }
  }

  async function completeJob() {
    if (!event) return;
    if (!workLogId) {
      Alert.alert(
        'No Active Session',
        'No work session was found for this event on this device. Please contact the studio to reconcile your hours.',
      );
      return;
    }
    setActionLoading(true);
    try {
      stopGps();
      await updateDoc(doc(db, 'workLogs', workLogId), {
        submittedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'weddings', weddingId!, 'events', eventId!), {
        status: 'completed',
        updatedAt: serverTimestamp(),
      });
      await AsyncStorage.removeItem(ASYNC_STORAGE_KEYS.activeWorkLogId);
      await AsyncStorage.removeItem(ASYNC_STORAGE_KEYS.activeBookingId);
      setWorkLogId(null);
      Alert.alert('Completed', 'Job marked complete. Thank you!');
    } catch (err) {
      log.warn('complete job failed', err);
      Alert.alert('Error', 'Could not complete the event.');
    } finally {
      setActionLoading(false);
    }
  }

  if (loading || !event) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={COLORS.accent} size="large" />
      </SafeAreaView>
    );
  }

  const eventDate = event.eventDate?.toDate?.() ?? new Date();

  // Couple/customer details are denormalized onto the event doc by the
  // admin editor and the inquiry flow. Crew cannot read the parent wedding
  // doc (firestore.rules), so the event copy is the reliable source.
  const brideName = event.brideName ?? wedding?.brideName ?? null;
  const groomName = event.groomName ?? wedding?.groomName ?? null;
  const customerName = event.customerName ?? wedding?.customerName ?? null;
  const customerPhone = event.customerPhone ?? wedding?.customerPhone ?? null;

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
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`);
  }

  const iconName =
    (WEDDING_EVENT_ICONS[event.eventType] as keyof typeof Ionicons.glyphMap) ||
    'calendar-outline';

  const isToday =
    eventDate.toDateString() === new Date().toDateString();

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title="Wedding Event"
        onBack={() => router.back()}
      />

      {workLogId && event.status === 'in_progress' && (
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
              {WEDDING_EVENT_FULL_LABELS[event.eventType]}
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
              {formatDate(eventDate)} · {event.startTime}–{event.endTime}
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

        <View style={{ marginBottom: 12 }}>
          <ProgressStageControl
            progress={event.progress}
            target={{
              kind: 'weddingEvent',
              weddingId: weddingId!,
              eventId: eventId!,
            }}
          />
        </View>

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

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>ACTIONS</Text>
          {event.status === 'team_assigned' && (
            <>
              <GoldButton
                title={isToday ? 'Start Event' : 'Start Event (event is not today)'}
                onPress={startJob}
                loading={actionLoading}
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
          {event.status === 'in_progress' && (
            <OutlineButton
              title="Mark Event Complete"
              onPress={completeJob}
              icon="checkmark"
              disabled={actionLoading}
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

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>CUSTOMER</Text>
          {customerName && (
            <Text style={styles.eventName}>{customerName}</Text>
          )}
          {customerPhone && (
            <TouchableOpacity
              onPress={() => Linking.openURL(`tel:${customerPhone}`)}
              style={[styles.row, { marginTop: 6 }]}
            >
              <Ionicons name="call" size={14} color={COLORS.accent} />
              <Text style={[styles.meta, { color: COLORS.accent }]}>
                {customerPhone}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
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
