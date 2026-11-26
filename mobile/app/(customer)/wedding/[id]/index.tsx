import { requirementsSummary } from '../../../../lib/shoot-catalogue';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import StudioUpiDetails from '../../../../components/StudioUpiDetails';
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
  RefreshControl,
  Linking,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, router as globalRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
  getDocs,
} from 'firebase/firestore';
import { callFn } from '../../../../lib/callFn';
import { openStudioPdf } from '../../../../lib/studio-pdf';

import { db } from '../../../../lib/firebase';
import { useAuth } from '../../../../hooks/useAuth';
import {
  COLORS,
  FONTS,
  formatDate,
  formatPrice,
  WEDDING_EVENT_FULL_LABELS,
  WEDDING_EVENT_ICONS,
  WEDDING_EVENT_STATUS_LABELS,
  WEDDING_STATUS_COLORS,
  WEDDING_STATUS_LABELS,
} from '../../../../constants';
import {
  ScreenHeader,
  GoldButton,
  OutlineButton,
  GlassView,
  HelpCard,
} from '../../../../components/ui';
import { LinearGradient } from 'expo-linear-gradient';
import LiveProgressTimeline from '../../../../components/LiveProgressTimeline';
import CrewContactReveal from '../../../../components/CrewContactReveal';
import LifecycleIndicator from '../../../../components/LifecycleIndicator';
import FeedbackForm from '../../../../components/FeedbackForm';
import ChangeRequestCard from '../../../../components/ChangeRequestCard';
import EventDeliveriesView from '../../../../components/EventDeliveriesView';
import type {
  WeddingDocument,
  WeddingEventDocument,
  WeddingSide,
  InstallmentDocument,
  AlbumLifecycle,
} from '../../../../types';
import { ALBUM_STAGE_LABELS } from '../../../../types';
import { log } from '@/lib/log';
import { useScreenLayout } from '../../../../lib/layout';
import { calendarDaysUntil, eventStartMillis } from '../../../../lib/workflow';
import { customerWeddingStatusLabel } from '../../../../lib/nextStep';

function openMaps(place: string) {
  if (!place.trim()) return;
  const q = encodeURIComponent(place.trim());
  void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`).catch(
    () => {
      Alert.alert('Could not open maps', place);
    },
  );
}

function hoursUntil(date: Date | null): number | null {
  if (!date) return null;
  return (date.getTime() - Date.now()) / 3_600_000;
}

export default function WeddingDetailScreen() {
  const rawId = useLocalSearchParams<{ id?: string | string[] }>().id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const router = useRouter();
  const { user } = useAuth();
  const layout = useScreenLayout();

  const [wedding, setWedding] = useState<WeddingDocument | null>(null);
  const [events, setEvents] = useState<WeddingEventDocument[]>([]);
  const [installments, setInstallments] = useState<InstallmentDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [acceptingQuote, setAcceptingQuote] = useState(false);
  const [changeRequestVisible, setChangeRequestVisible] = useState(false);
  const [changeRequestText, setChangeRequestText] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [eventsError, setEventsError] = useState(false);
  const [installmentsError, setInstallmentsError] = useState(false);

  useEffect(() => {
    if (!id) { setLoading(false); setLoadError('Wedding unavailable.'); return; }
    setLoading(true);
    setLoadError(null);
    setWedding(null);
    let cancelled = false;
    const unsub = onSnapshot(
      doc(db, 'weddings', id),
      (snap) => {
        if (cancelled) return;
        setRefreshing(false);
        if (snap.exists()) {
          const data = snap.data();
          setWedding({ id: snap.id, ...data, primaryLocation: data.primaryLocation || data.eventLocation || '' } as WeddingDocument);
        } else {
          setWedding(null);
          setLoadError('Wedding not found. It may have been removed or your access changed.');
        }
        setLoading(false);
      },
      (err) => {
        if (cancelled) return;
        log.warn('wedding listener error', err);
        setWedding(null);
        setLoadError('Could not load your wedding. Check your connection and try again.');
        setRefreshing(false);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [id, retry]);

  const advancePaid = wedding?.advance?.status === 'paid';

  useEffect(() => {
    if (!id) {
      setEvents([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'weddings', id, 'events'),
      (snap) => {
        setEventsError(false);
        setEvents(
          snap.docs.map((d) => ({ ...d.data(), id: d.id, weddingId: id } as WeddingEventDocument))
            .sort((a, b) => (eventStartMillis(a.eventDate?.toDate?.(), a.startTime) || Infinity) - (eventStartMillis(b.eventDate?.toDate?.(), b.startTime) || Infinity)),
        );
      },
      (err) => {
        log.warn('wedding events listener failed', err);
        setEventsError(true);
      },
    );
    return () => unsub();
  }, [id, retry]);

  useEffect(() => {
    if (!id || !advancePaid) {
      setInstallments([]);
      return;
    }
    const unsub = onSnapshot(
      query(
        collection(db, 'installments'),
        where('weddingId', '==', id),
        orderBy('installmentNumber', 'asc'),
      ),
      (snap) => {
        setInstallmentsError(false);
        setInstallments(
          snap.docs.map((d) => ({ id: d.id, ...d.data() } as InstallmentDocument)),
        );
      },
      (err) => {
        log.warn('wedding installments listener failed', err);
        setInstallmentsError(true);
      },
    );
    return () => unsub();
  }, [id, advancePaid, retry]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setRetry(value => value + 1);
  }, []);

  if (loading) return <SafeAreaView style={styles.center}><ActivityIndicator color={COLORS.accent} size="large" /></SafeAreaView>;
  if (!wedding || loadError) return <SafeAreaView style={styles.center}>
    <Text style={{ color: COLORS.textPrimary, textAlign: 'center', padding: 24 }}>{loadError || 'Wedding unavailable.'}</Text>
    <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} />
    <OutlineButton title="Go back" onPress={() => router.back()} style={{ marginTop: 12 }} />
  </SafeAreaView>;

  const unlocked = wedding.advance?.status === 'paid';

  function confirmAcceptQuotation() {
    if (acceptingQuote) return;
    const total = wedding?.quotation?.totalAmount;
    Alert.alert(
      'Accept this price?',
      `${total != null ? `Total ${formatPrice(total)}. ` : ''}You are not paying anything right now — we will tell you the booking amount next.`,
      [
        { text: 'Not yet', style: 'cancel' },
        { text: 'Yes, accept', onPress: () => void acceptQuotation() },
      ],
    );
  }

  async function acceptQuotation() {
    setAcceptingQuote(true);
    try {
      await callFn('acceptQuotation', { weddingId: id, expectedVersion: wedding?.quotation?.version ?? 0 });
      Alert.alert('Price accepted', 'Thank you. We will tell you the booking amount next.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not accept';
      Alert.alert(
        'Could not accept quotation',
        msg,
      );
    } finally {
      setAcceptingQuote(false);
    }
  }

  async function sendChangeRequest() {
    if (!user || !id || !changeRequestText.trim() || sendingRequest) return;
    setSendingRequest(true);
    try {
      await callFn('sendStudioMessage', { parentType: 'wedding', parentId: id, text: changeRequestText.trim() });
      setChangeRequestText('');
      setChangeRequestVisible(false);
      Alert.alert('Sent', 'Your request was sent to the studio.');
    } catch {
      Alert.alert('Error', 'Could not send request.');
    } finally {
      setSendingRequest(false);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title={`${wedding.brideName} & ${wedding.groomName}`}
        onBack={() => router.back()}
        rightAction={
          <TouchableOpacity
            onPress={() => router.push(`/(customer)/wedding/${wedding.id}/chat` as never)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Open studio chat"
          >
            <Ionicons name="chatbubble-ellipses-outline" size={22} color={COLORS.accent} />
          </TouchableOpacity>
        }
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[
          styles.scroll,
          { paddingHorizontal: layout.pad, paddingBottom: layout.tabClear + 24 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.accent}
          />
        }
      >
        {(eventsError || installmentsError) && <View style={{ gap: 12, paddingVertical: 12 }}><Text style={{ color: COLORS.error }}>{eventsError ? 'Could not load functions. ' : ''}{installmentsError ? 'Could not load payment details.' : ''}</Text><OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} /></View>}
        {!unlocked && (
          <>
            <WeddingHero wedding={wedding} />
            <JourneyTimeline status={wedding.status} />
            <StatusBanner status={wedding.status} />
            <LockedView
              wedding={wedding}
              events={events}
              onAcceptQuote={confirmAcceptQuotation}
              acceptingQuote={acceptingQuote}
              onRequestChanges={() => setChangeRequestVisible(true)}
            />
          </>
        )}

        {unlocked && (
          <UnlockedView
            wedding={wedding}
            events={events}
            installments={installments}
          />
        )}

        {!unlocked && (
          <>
            <ChangeRequestCard
              parentType="wedding"
              parentId={wedding.id}
              visible={
                !(['completed', 'delivered', 'cancelled'] as string[]).includes(
                  wedding.status,
                )
              }
            />
            <HelpCard
              context={`quotation help for the wedding of ${wedding.brideName} and ${wedding.groomName}`}
              style={styles.helpBlock}
            />
          </>
        )}
      </ScrollView>

      {/* Change request modal */}
      <Modal
        visible={changeRequestVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setChangeRequestVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Request Changes</Text>
            <Text style={styles.modalSubtitle}>
              Tell us what you&apos;d like to adjust. The studio will reply in
              chat.
            </Text>
            <TextInput
              style={styles.modalInput}
              value={changeRequestText}
              onChangeText={setChangeRequestText}
              placeholder="e.g. Please reduce drone coverage…"
              placeholderTextColor={COLORS.textTertiary}
              multiline
              maxLength={1000}
              accessibilityLabel="Changes you would like"
            />
            <View style={styles.modalActions}>
              <OutlineButton
                title="Cancel"
                onPress={() => setChangeRequestVisible(false)}
                style={{ flex: 1 }}
              />
              <View style={{ width: 10 }} />
              <GoldButton
                title="Send"
                loading={sendingRequest}
                onPress={sendChangeRequest}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

// ───────────────────────────────────────────────────────────

function WeddingHero({ wedding }: { wedding: WeddingDocument }) {
  const date = wedding.weddingDate?.toDate?.() ?? null;
  const days = calendarDaysUntil(date);
  return (
    <View style={styles.hero}>
      <LinearGradient
        colors={[
          'rgba(232,201,122,0.22)',
          'rgba(201,168,76,0.10)',
          'rgba(168,136,48,0.04)',
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <GlassView variant="accent" borderless style={StyleSheet.absoluteFill} />
      <View style={styles.heroInner}>
        <Text style={styles.heroEyebrow}>THE WEDDING</Text>
        <Text style={styles.heroCouple}>
          {wedding.brideName}{' '}
          <Text style={{ color: '#F5F2EA' }}>&</Text>{' '}
          {wedding.groomName}
        </Text>
        <Text style={styles.heroDate}>
          {date ? formatDate(date) : 'Date to be confirmed'}
        </Text>
        <TouchableOpacity
          onPress={() => openMaps(wedding.primaryLocation)}
          accessibilityRole="button"
          disabled={!wedding.primaryLocation}
          accessibilityLabel={wedding.primaryLocation ? 'Open venue in maps' : 'Wedding date'}
        >
          <Text style={styles.heroLocation} numberOfLines={2}>
            {wedding.primaryLocation}
          </Text>
        </TouchableOpacity>

        {days !== null && (
          <View style={styles.heroCountdown}>
            <Text style={styles.heroCountdownNumber}>
              {days > 0 ? days : days === 0 ? 'Today' : 'Past'}
            </Text>
            {days > 0 && (
              <Text style={styles.heroCountdownLabel}>
                {days === 1 ? 'day away' : 'days away'}
              </Text>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const JOURNEY_STEPS: {
  key: WeddingDocument['status'];
  label: string;
}[] = [
  { key: 'inquiry', label: 'Enquiry' },
  { key: 'quotation_sent', label: 'Quote' },
  { key: 'advance_pending', label: 'Advance' },
  { key: 'active', label: 'Active' },
  { key: 'delivered', label: 'Delivered' },
];

function journeyIndex(status: WeddingDocument['status']): number {
  // Map any status to the nearest milestone on the visible track.
  switch (status) {
    case 'inquiry':
      return 0;
    case 'quotation_sent':
    case 'quotation_accepted':
      return 1;
    case 'advance_pending':
      return 2;
    case 'active':
    case 'completed':
      return 3;
    case 'delivered':
      return 4;
    default:
      return 0;
  }
}

function JourneyTimeline({ status }: { status: WeddingDocument['status'] }) {
  const current = journeyIndex(status);
  return (
    <View style={styles.journey}>
      {JOURNEY_STEPS.map((s, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <React.Fragment key={s.key}>
            <View style={styles.journeyStep}>
              <View
                style={[
                  styles.journeyDot,
                  done && styles.journeyDotDone,
                  active && styles.journeyDotActive,
                ]}
              >
                {done ? (
                  <Ionicons name="checkmark" size={10} color={COLORS.bg} />
                ) : active ? (
                  <View style={styles.journeyDotInner} />
                ) : null}
              </View>
              <Text
                style={[
                  styles.journeyLabel,
                  (active || done) && styles.journeyLabelActive,
                ]}
                numberOfLines={1}
              >
                {s.label}
              </Text>
            </View>
            {i < JOURNEY_STEPS.length - 1 && (
              <View
                style={[
                  styles.journeyBar,
                  i < current && styles.journeyBarDone,
                ]}
              />
            )}
          </React.Fragment>
        );
      })}
    </View>
  );
}

function StatusBanner({ status }: { status: WeddingDocument['status'] }) {
  const color = WEDDING_STATUS_COLORS[status];
  const label = customerWeddingStatusLabel(status, WEDDING_STATUS_LABELS[status]);

  const messages: Record<WeddingDocument['status'], string> = {
    inquiry: 'Enquiry received. We\'ll send your price within 24 hours.',
    quotation_sent: 'Your price is ready — review and accept below.',
    quotation_accepted: 'Price accepted. We will tell you the booking amount next.',
    advance_pending: 'Pay the booking amount to the studio by UPI or cash to confirm your dates.',
    active: 'Date confirmed. Open Bride and Groom to see each team.',
    completed: 'Functions are done. Photos and album are in progress.',
    delivered: 'Photos, videos, and album are with you.',
    cancelled: 'This booking is cancelled. Call us if this is a mistake.',
  };

  return (
    <View
      style={[
        styles.banner,
        { borderColor: `${color}55`, backgroundColor: `${color}14` },
      ]}
    >
      <View style={[styles.bannerDot, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.bannerTitle, { color }]}>{label}</Text>
        <Text style={styles.bannerBody}>{messages[status]}</Text>
      </View>
    </View>
  );
}

function LockedView({
  wedding,
  events,
  onAcceptQuote,
  acceptingQuote,
  onRequestChanges,
}: {
  wedding: WeddingDocument;
  events: WeddingEventDocument[];
  onAcceptQuote: () => void;
  acceptingQuote: boolean;
  onRequestChanges: () => void;
}) {
  const awaitingDecision = wedding.status === 'quotation_sent';
  const preview =
    events.length > 0
      ? events.map((e) => ({
          key: e.id,
          name: e.customLabel || WEDDING_EVENT_FULL_LABELS[e.eventType],
          date: e.eventDate?.toDate?.() ?? null,
          location: e.location,
          serviceRequirements: e.serviceRequirements,
          coverageSide: e.coverageSide,
        }))
      : (wedding.requestedEvents ?? []).map((e, i) => ({
          key: `${e.eventType}-${i}`,
          name: e.customLabel || WEDDING_EVENT_FULL_LABELS[e.eventType],
          date: e.eventDate?.toDate?.() ?? null,
          location: e.location,
          serviceRequirements: e.serviceRequirements,
          coverageSide: e.coverageSide,
        }));
  return (
    <>
      {/* Quotation card: the price sits right next to the decision buttons */}
      {awaitingDecision && (
        <View style={styles.card}>
          <QuoteDetails wedding={wedding} />
          <View style={{ height: 14 }} />
          <GoldButton
            title="Accept this price"
            onPress={onAcceptQuote}
            loading={acceptingQuote}
            icon="checkmark-circle"
          />
          <View style={{ height: 10 }} />
          <OutlineButton
            title="Request changes"
            onPress={onRequestChanges}
            icon="chatbubble-ellipses-outline"
          />
        </View>
      )}

      {(wedding.status === 'advance_pending' || wedding.advance?.status === 'requested') &&
        wedding.advance?.amount != null && (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>BOOKING AMOUNT</Text>
          <Text style={styles.quoteTotal}>
            {formatPrice(wedding.advance.amount)}
          </Text>
          <Text style={styles.quoteVersion}>
            Pay the studio directly by UPI or cash to confirm your dates — we&apos;ll mark it here once received.
          </Text>
          <StudioUpiDetails />
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.sectionLabel}>YOUR FUNCTIONS</Text>
        {preview.length === 0 ? (
          <Text style={styles.lockedLabel}>
            Function names appear here once the studio saves your dates.
          </Text>
        ) : (
          preview.map((ev) => (
            <View key={ev.key} style={styles.previewEvent}>
              <Text style={styles.previewEventName}>{ev.name}</Text>
              <Text style={styles.previewEventMeta}>
                {ev.date ? formatDate(ev.date) : 'Date to be confirmed'}
                {ev.location ? ` · ${ev.location}` : ''}
              </Text><Text style={styles.previewEventMeta}>{requirementsSummary(ev.serviceRequirements)}{ev.coverageSide ? ` · ${ev.coverageSide} side` : ''}</Text>
            </View>
          ))
        )}
        <Text style={styles.lockedLabel}>
          Team names appear 48 hours before each function, once your
          booking amount is received.
        </Text>
      </View>

      {!awaitingDecision && <CollapsibleQuote wedding={wedding} />}

      {/* Value prop */}
      <View style={[styles.card, styles.valueCard]}>
        <Text style={styles.valueBig}>Dedicated team for every function</Text>
        <View style={styles.valueList}>
          {[
            'Separate team per event',
            'Bride and groom side coverage',
            'Live shoot-day progress',
            'Photo & video deliverables',
          ].map((t) => (
            <View key={t} style={styles.valueRow}>
              <Ionicons name="checkmark-circle" size={14} color={COLORS.accent} />
              <Text style={styles.valueText}>{t}</Text>
            </View>
          ))}
        </View>
      </View>
    </>
  );
}

function pickDefaultExpandedEventId(
  events: WeddingEventDocument[],
): string | null {
  if (events.length === 0) return null;
  const live = events.find((e) => e.status === 'in_progress');
  if (live) return live.id;
  const now = Date.now();
  const upcoming = events.find((e) => {
    const d = e.eventDate?.toDate?.();
    return d != null && d.getTime() >= now;
  });
  if (upcoming) return upcoming.id;
  for (let i = events.length - 1; i >= 0; i--) {
    const d = events[i].eventDate?.toDate?.();
    if (d && d.getTime() < now) return events[i].id;
  }
  return events[0].id;
}

type DashTab = 'now' | 'bride' | 'groom' | 'album' | 'pay';

const DASH_TABS: { id: DashTab; label: string }[] = [
  { id: 'now', label: 'Now' },
  { id: 'bride', label: 'Bride' },
  { id: 'groom', label: 'Groom' },
  { id: 'album', label: 'Album' },
  { id: 'pay', label: 'Pay' },
];

function emptyAlbum(): AlbumLifecycle {
  return { stage: 'not_started', history: [], updatedAt: null };
}

function nowCopy(wedding: WeddingDocument, events: WeddingEventDocument[]): {
  title: string;
  body: string;
} {
  const live = events.find((e) => e.status === 'in_progress');
  if (live) {
    const name =
      live.customLabel || WEDDING_EVENT_FULL_LABELS[live.eventType];
    return {
      title: `${name} is live`,
      body: 'Bride and groom teams are on location. Open those tabs to see each side.',
    };
  }
  const albumEvent = events.find(
    (e) => e.album && e.album.stage !== 'not_started' && e.album.stage !== 'delivered',
  );
  if (albumEvent?.album) {
    return {
      title: 'Album in progress',
      body: `${ALBUM_STAGE_LABELS[albumEvent.album.stage]} — open the Album tab.`,
    };
  }
  if (wedding.status === 'delivered') {
    return { title: 'Delivered', body: 'Photos, videos, and album are with you.' };
  }
  return {
    title: customerWeddingStatusLabel(wedding.status, WEDDING_STATUS_LABELS[wedding.status]),
    body: 'Use Bride and Groom to see each team. Album shows studio updates.',
  };
}

function UnlockedView({
  wedding,
  events,
  installments,
}: {
  wedding: WeddingDocument;
  events: WeddingEventDocument[];
  installments: InstallmentDocument[];
}) {
  const total = wedding.quotation?.totalAmount ?? 0;
  const paidAdvance = wedding.advance?.paidAmount ?? 0;
  const paidInstallments = installments
    .filter((i) => i.status === 'paid')
    .reduce((acc, i) => acc + (i.amount ?? 0), 0);
  const paid = paidAdvance + paidInstallments;
  const remaining = Math.max(0, total - paid);
  const paymentDue =
    remaining > 0 || installments.some((i) => i.status === 'requested');

  const [tab, setTab] = useState<DashTab>('now');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const id = pickDefaultExpandedEventId(events);
    return id ? new Set([id]) : new Set();
  });
  const [receiptLoading, setReceiptLoading] = useState(false);
  const seededExpand = useRef(events.length > 0);

  useEffect(() => {
    if (seededExpand.current || events.length === 0) return;
    const id = pickDefaultExpandedEventId(events);
    if (id) setExpandedIds(new Set([id]));
    seededExpand.current = true;
  }, [events]);

  function toggleEvent(id: string) {
    setExpandedIds((prev) => {
      return prev.has(id) ? new Set() : new Set([id]);
    });
  }

  const happening = nowCopy(wedding, events);
  const date = wedding.weddingDate?.toDate?.();

  return (
    <>
      <View style={styles.slimHero}>
        <Text style={styles.slimCouple}>
          {wedding.brideName} & {wedding.groomName}
        </Text>
        <TouchableOpacity
          onPress={() => openMaps(wedding.primaryLocation)}
          accessibilityRole="button"
          disabled={!wedding.primaryLocation}
          accessibilityLabel={wedding.primaryLocation ? 'Open venue in maps' : 'Wedding date'}
        >
          <Text style={styles.slimMeta} numberOfLines={2}>
            {date ? formatDate(date) : 'Date to be confirmed'}{wedding.primaryLocation ? ` · ${wedding.primaryLocation}` : ''}
          </Text>
        </TouchableOpacity>
        {(wedding.brideSideContact || wedding.groomSideContact) && (
          <Text style={styles.slimContacts} numberOfLines={2}>
            {wedding.brideSideContact
              ? `Bride family ${wedding.brideSideContact}`
              : ''}
            {wedding.brideSideContact && wedding.groomSideContact ? '  ·  ' : ''}
            {wedding.groomSideContact
              ? `Groom family ${wedding.groomSideContact}`
              : ''}
          </Text>
        )}
        <View style={styles.viewAsRow}>
          <Text style={styles.viewAsHint}>Viewing as</Text>
          <View style={styles.viewAsPills}>
            {(
              [
                { id: 'now' as const, label: 'Both' },
                { id: 'bride' as const, label: wedding.brideName.split(' ')[0] || 'Bride' },
                { id: 'groom' as const, label: wedding.groomName.split(' ')[0] || 'Groom' },
              ] as const
            ).map((opt) => {
              const on =
                opt.id === 'now'
                  ? tab !== 'bride' && tab !== 'groom'
                  : tab === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => setTab(opt.id === 'now' ? 'now' : opt.id)}
                  style={[styles.viewAsPill, on && styles.viewAsPillOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text
                    style={[styles.viewAsPillText, on && styles.viewAsPillTextOn]}
                    numberOfLines={1}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      <View style={styles.dashTabs}>
        {DASH_TABS.map((t) => {
          const on = tab === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[styles.dashTab, on && styles.dashTabOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.dashTabText, on && styles.dashTabTextOn]}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {tab === 'now' && (
        <>
          <View style={[styles.card, styles.nowCard]}>
            <Text style={styles.sectionLabel}>WHAT'S HAPPENING</Text>
            <Text style={styles.nowTitle}>{happening.title}</Text>
            <Text style={styles.nowBody}>{happening.body}</Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>FUNCTIONS</Text>
            {events.length === 0 ? (
              <Text style={styles.mutedNote}>No events yet.</Text>
            ) : (
              events.map((ev) => (
                <EventCard
                  key={ev.id}
                  event={ev}
                  customerId={wedding.customerId}
                  expanded={expandedIds.has(ev.id)}
                  onToggle={() => toggleEvent(ev.id)}
                />
              ))
            )}
          </View>
          <OutlineButton
            title="Message the studio"
            icon="chatbubbles-outline"
            onPress={() =>
              globalRouter.push(
                `/(customer)/wedding/${wedding.id}/chat` as never,
              )
            }
          />
        </>
      )}

      {(tab === 'bride' || tab === 'groom') && (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>
            {tab === 'bride' ? 'BRIDE SIDE TEAM' : 'GROOM SIDE TEAM'}
          </Text>
          <Text style={styles.mutedNote}>
            Same login for both families. This tab is only{' '}
            {tab === 'bride' ? wedding.brideName : wedding.groomName}&apos;s
            crew and coverage.
          </Text>
          <View style={{ height: 12 }} />
          {events.length === 0 ? (
            <Text style={styles.mutedNote}>No events yet.</Text>
          ) : (
            events.map((ev) => (
              <EventCard
                key={`${tab}-${ev.id}`}
                event={ev}
                customerId={wedding.customerId}
                expanded={expandedIds.has(ev.id)}
                onToggle={() => toggleEvent(ev.id)}
                fixedSide={tab}
              />
            ))
          )}
        </View>
      )}

      {tab === 'album' && (
        <>
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>IN YOUR PACKAGE</Text>
            <View style={styles.deliverGrid}>
              {(
                [
                  ['photos', 'Photos', 'camera'],
                  ['videos', 'Videos', 'videocam'],
                  ['album', 'Album', 'book'],
                  ['droneShots', 'Drone', 'paper-plane'],
                  ['cinematicFilm', 'Cinematic', 'film'],
                ] as const
              ).map(([key, label, icon]) => {
                const on = !!wedding.deliverables?.[key];
                return (
                  <View
                    key={key}
                    style={[
                      styles.deliverChip,
                      on && {
                        borderColor: 'rgba(201,168,76,0.4)',
                        backgroundColor: 'rgba(201,168,76,0.08)',
                      },
                    ]}
                  >
                    <Ionicons
                      name={icon as keyof typeof Ionicons.glyphMap}
                      size={16}
                      color={on ? COLORS.accent : COLORS.textTertiary}
                    />
                    <Text
                      style={[
                        styles.deliverLabel,
                        { color: on ? COLORS.textPrimary : COLORS.textTertiary },
                      ]}
                    >
                      {label}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
          {events.map((ev) => (
            <View key={`alb-${ev.id}`} style={styles.card}>
              <Text style={styles.eventName}>
                {ev.customLabel || WEDDING_EVENT_FULL_LABELS[ev.eventType]}
              </Text>
              <Text style={styles.mutedNote}>
                {ALBUM_STAGE_LABELS[ev.album?.stage ?? 'not_started']}
              </Text>
              <View style={{ height: 10 }} />
              {(wedding.deliverables?.album || ev.album) && (
                <LifecycleIndicator
                  track="album"
                  lifecycle={ev.album ?? emptyAlbum()}
                />
              )}
              {ev.diskDelivery && (
                <View style={{ marginTop: 16 }}>
                  <LifecycleIndicator
                    track="diskDelivery"
                    lifecycle={ev.diskDelivery}
                  />
                </View>
              )}
              {!wedding.deliverables?.album && !ev.album && !ev.diskDelivery && (
                <Text style={styles.mutedNote}>
                  No album or disk tracking on this function yet.
                </Text>
              )}
            </View>
          ))}
          {events.length === 0 && (
            <View style={styles.card}>
              <Text style={styles.mutedNote}>
                Album status appears here when the studio updates it.
              </Text>
            </View>
          )}
        </>
      )}

      {tab === 'pay' && (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>PAYMENTS</Text>
          {paymentDue && <StudioUpiDetails />}
          <View style={styles.payRow}>
            <Text style={styles.payRowLabel}>Total package</Text>
            <Text style={styles.payRowValue}>{formatPrice(total)}</Text>
          </View>
          <View style={styles.payRow}>
            <Text style={styles.payRowLabel}>Paid</Text>
            <Text style={[styles.payRowValue, { color: COLORS.success }]}>
              {formatPrice(paid)}
            </Text>
          </View>
          <View style={styles.payRow}>
            <Text style={styles.payRowLabel}>Remaining</Text>
            <Text style={styles.payRowValue}>{formatPrice(remaining)}</Text>
          </View>
          {installments.length > 0 && (
            <View style={{ marginTop: 14 }}>
              <Text style={styles.sectionLabelSmall}>INSTALLMENTS</Text>
              {installments.map((inst) => (
                <View key={inst.id} style={styles.instRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.instTitle}>
                      Installment {inst.installmentNumber}
                    </Text>
                    <Text style={styles.instSub}>
                      {formatPrice(inst.amount)}
                      {inst.dueDate?.toDate
                        ? ` • due ${formatDate(inst.dueDate.toDate())}`
                        : ''}
                    </Text>
                  </View>
                  {inst.status === 'paid' ? (
                    <Text style={[styles.instStatus, { color: COLORS.success }]}>
                      Paid
                    </Text>
                  ) : inst.status === 'requested' ? (
                    <Text style={styles.instStatus}>Due now</Text>
                  ) : (
                    <Text style={styles.instStatus}>Pending</Text>
                  )}
                </View>
              ))}
            </View>
          )}
          {paymentDue && (
            <Text style={styles.mutedNote}>
              Pay the studio directly by UPI or cash — we&apos;ll mark it here once received.
            </Text>
          )}
          {paid > 0 && (
            <>
              <View style={{ height: 14 }} />
              <OutlineButton
                title="Download receipts PDF"
                icon="download-outline"
                loading={receiptLoading}
                onPress={async () => {
                  setReceiptLoading(true);
                  try {
                    await openStudioPdf('receipt', {
                      parentType: 'wedding',
                      parentId: wedding.id,
                    });
                  } finally {
                    setReceiptLoading(false);
                  }
                }}
              />
            </>
          )}
        </View>
      )}

      {tab === 'pay' && <CollapsibleQuote wedding={wedding} />}
    </>
  );
}

function EventCard({
  event,
  customerId,
  expanded,
  onToggle,
  fixedSide,
}: {
  event: WeddingEventDocument;
  customerId: string;
  expanded: boolean;
  onToggle: () => void;
  fixedSide?: WeddingSide;
}) {
  const [side, setSide] = useState<WeddingSide>(fixedSide ?? 'bride');
  useEffect(() => {
    if (fixedSide) setSide(fixedSide);
  }, [fixedSide]);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const rawSide = side === 'bride' ? event.brideSide : event.groomSide;
  const sideData = {
    teamLeadId: rawSide?.teamLeadId ?? null,
    teamLeadName: rawSide?.teamLeadName ?? null,
    photographerIds: rawSide?.photographerIds ?? [],
    photographerNames: rawSide?.photographerNames ?? [],
    videographerIds: rawSide?.videographerIds ?? [],
    videographerNames: rawSide?.videographerNames ?? [],
  };

  // Duplicate-rating guard: local state alone resets on remount, letting a
  // customer stack unlimited ratings for the same event.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Constrain to this customer — rules allow per-doc reads only when
        // customerId matches, so an unconstrained query can be denied whole.
        const snap = await getDocs(
          query(
            collection(db, 'ratings'),
            where('weddingEventId', '==', event.id),
            where('customerId', '==', customerId),
          ),
        );
        if (!cancelled && !snap.empty) setFeedbackSubmitted(true);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [event.id, customerId]);

  const date = event.eventDate?.toDate?.();
  const iconName =
    (WEDDING_EVENT_ICONS[event.eventType] as keyof typeof Ionicons.glyphMap) ||
    'calendar-outline';
  const showFeedback =
    !feedbackSubmitted &&
    (event.status === 'delivered' || event.album?.stage === 'delivered');

  return (
    <View style={styles.eventCard}>
      <TouchableOpacity
        onPress={onToggle}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={styles.eventToggle}
      >
        <View style={styles.eventHead}>
          <Ionicons name={iconName} size={18} color={COLORS.accent} />
          <Text style={styles.eventName}>
            {event.customLabel || WEDDING_EVENT_FULL_LABELS[event.eventType]}
          </Text>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={COLORS.textSecondary}
          />
        </View>
        <Text style={styles.eventMeta}>{requirementsSummary(event.serviceRequirements)}{event.coverageSide ? ` · ${event.coverageSide} side` : ''}</Text>
        <View style={styles.eventStatusRow}>
          <Text style={styles.eventStatusPill}>
            {WEDDING_EVENT_STATUS_LABELS[event.status]}
          </Text>
        </View>
        <Text style={styles.eventMeta}>
          {date ? formatDate(date) : 'Date not fixed'}
          {event.startTime && event.endTime ? ` · ${event.startTime}–${event.endTime}` : ''}
        </Text>
        <Text style={styles.eventMeta}>
          {event.location}
        </Text>
      </TouchableOpacity>

      {expanded && (
        <View style={styles.eventBody}>
          {event.status === 'in_progress' && (
            <View style={styles.liveRow}>
              <View style={styles.livePulse} />
              <Text style={styles.liveText}>LIVE — your team is on location</Text>
            </View>
          )}

          {!fixedSide && (
          <View style={styles.sideTabs}>
            {(['bride', 'groom'] as const).map((s) => {
              const active = side === s;
              return (
                <TouchableOpacity
                  key={s}
                  onPress={() => setSide(s)}
                  style={[styles.sideTab, active && styles.sideTabActive]}
                >
                  <Text
                    style={[
                      styles.sideTabText,
                      active && styles.sideTabTextActive,
                    ]}
                  >
                    {s === 'bride' ? 'Bride Side' : 'Groom Side'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          )}

          {(() => {
            const hrs = hoursUntil(date ?? null);
            const crewReady = hrs != null && hrs <= 48;
            if (!crewReady) {
              const untilReveal = hrs != null ? Math.max(1, Math.ceil((hrs - 48) / 24)) : null;
              return (
                <Text style={styles.mutedNote}>
                  {untilReveal != null
                    ? `Team names appear in ${untilReveal} day${untilReveal === 1 ? '' : 's'} (48 hours before this function).`
                    : 'Team names appear 48 hours before this function.'}
                </Text>
              );
            }
            if (
              sideData.teamLeadId == null &&
              sideData.photographerIds.length === 0 &&
              sideData.videographerIds.length === 0
            ) {
              return (
                <Text style={styles.mutedNote}>
                  The studio has not assigned this side yet.
                </Text>
              );
            }
            return null;
          })() || (
            <View>
              {sideData.teamLeadId && (
                <TeamRow
                  role="Team Lead"
                  name={sideData.teamLeadName || 'Team Lead'}
                  accent
                />
              )}
              {sideData.photographerIds.map((uid, i) => (
                <TeamRow
                  key={`p-${uid}`}
                  role="Photographer"
                  name={sideData.photographerNames[i] || 'Photographer'}
                />
              ))}
              {sideData.videographerIds.map((uid, i) => (
                <TeamRow
                  key={`v-${uid}`}
                  role="Videographer"
                  name={sideData.videographerNames[i] || 'Videographer'}
                />
              ))}
            </View>
          )}

          {event.progress && (
            <View style={styles.eventProgressBlock}>
              <Text style={styles.eventProgressLabel}>LIVE TRACKING</Text>
              <LiveProgressTimeline progress={event.progress} />
            </View>
          )}

          {hoursUntil(date ?? null) != null &&
            (hoursUntil(date ?? null) as number) <= 48 &&
            (sideData.teamLeadId ||
            sideData.photographerIds.length > 0 ||
            sideData.videographerIds.length > 0) && (
            <View style={styles.eventProgressBlock}>
              <Text style={styles.eventProgressLabel}>CREW CONTACT</Text>
              <CrewContactReveal
                target={{
                  kind: 'weddingEvent',
                  weddingId: event.weddingId,
                  eventId: event.id,
                }}
              />
            </View>
          )}

          {!fixedSide && (
            <EventDeliveriesView parentId={`${event.weddingId}__${event.id}`} weddingId={event.weddingId} />
          )}

          {!fixedSide && (event.album || event.diskDelivery) && (
            <View style={styles.eventProgressBlock}>
              <Text style={styles.eventProgressLabel}>POST-EVENT TRACKING</Text>
              {event.diskDelivery && (
                <LifecycleIndicator
                  track="diskDelivery"
                  lifecycle={event.diskDelivery}
                />
              )}
              {event.album && event.diskDelivery && (
                <View style={{ height: 16 }} />
              )}
              {event.album && (
                <LifecycleIndicator track="album" lifecycle={event.album} />
              )}
            </View>
          )}

          {showFeedback && (
            <View style={styles.eventProgressBlock}>
              <Text style={styles.eventProgressLabel}>FEEDBACK</Text>
              <FeedbackForm
                target={{
                  kind: 'weddingEvent',
                  weddingId: event.weddingId,
                  eventId: event.id,
                }}
                customerId={customerId}
                showAlbum={event.album?.stage === 'delivered'}
                showDelivery={
                  event.diskDelivery?.stage === 'delivered_to_customer'
                }
                onSubmitted={() => setFeedbackSubmitted(true)}
              />
            </View>
          )}

          {feedbackSubmitted && (
            <View style={styles.eventProgressBlock}>
              <Text style={styles.feedbackThanks}>
                ✓ Thanks for your feedback!
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function TeamRow({
  role,
  name,
  accent,
}: {
  role: string;
  name: string;
  accent?: boolean;
}) {
  return (
    <View style={[styles.teamRow, accent && styles.teamRowAccent]}>
      <View
        style={[
          styles.teamAvatar,
          accent && { backgroundColor: 'rgba(201,168,76,0.2)' },
        ]}
      >
        <Text
          style={[
            styles.teamAvatarText,
            accent && { color: COLORS.accent },
          ]}
        >
          {(name.match(/^\S/) ?? 'T')[0].toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.teamName}>{name}</Text>
        <Text style={styles.teamRole}>{role}</Text>
      </View>
    </View>
  );
}

// ── styles ────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: { padding: 20, paddingBottom: 60 },
  helpBlock: { marginTop: 24 },
  slimHero: {
    marginBottom: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  slimCouple: {
    fontFamily: FONTS.heading,
    fontSize: 22,
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  slimMeta: {
    marginTop: 4,
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  slimContacts: {
    marginTop: 8,
    fontFamily: FONTS.body,
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  previewEvent: {
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  previewEventName: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  previewEventMeta: {
    marginTop: 4,
    fontFamily: FONTS.body,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  viewAsRow: {
    marginTop: 12,
    gap: 8,
  },
  viewAsHint: {
    fontFamily: FONTS.body,
    fontSize: 12.5,
    color: COLORS.textSecondary,
  },
  viewAsPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  viewAsPill: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    justifyContent: 'center',
    maxWidth: 140,
  },
  viewAsPillOn: {
    borderColor: 'rgba(201,168,76,0.4)',
    backgroundColor: 'rgba(201,168,76,0.12)',
  },
  viewAsPillText: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  viewAsPillTextOn: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
  },
  dashTabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 4,
    marginBottom: 14,
    gap: 4,
  },
  dashTab: {
    flexGrow: 1,
    minWidth: 64,
    minHeight: 44,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  dashTabOn: {
    backgroundColor: COLORS.bgElevated,
  },
  dashTabText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
    color: COLORS.textSecondary,
  },
  dashTabTextOn: {
    color: COLORS.accent,
  },
  nowCard: {
    borderColor: 'rgba(201,168,76,0.28)',
    backgroundColor: 'rgba(201,168,76,0.07)',
  },
  nowTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: 20,
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  nowBody: {
    fontFamily: FONTS.body,
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.textSecondary,
  },

  hero: {
    marginBottom: 16,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.28)',
  },
  heroInner: {
    padding: 22,
  },
  heroEyebrow: {
    color: '#F5F2EA',
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
    letterSpacing: 1.6,
    marginBottom: 6,
  },
  heroCouple: {
    color: '#F5F2EA',
    fontFamily: FONTS.heading,
    fontSize: 26,
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  heroDate: {
    color: 'rgba(245,245,240,0.75)',
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
    marginBottom: 4,
  },
  heroLocation: {
    color: '#F5F2EA',
    fontFamily: FONTS.body,
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  heroCountdown: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(201,168,76,0.18)',
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  heroCountdownNumber: {
    color: '#F5F2EA',
    fontFamily: FONTS.heading,
    fontSize: 28,
    letterSpacing: -1,
  },
  heroCountdownLabel: {
    color: 'rgba(245,245,240,0.8)',
    fontFamily: FONTS.bodyMedium,
    fontSize: 13,
  },

  journey: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
    paddingHorizontal: 2,
    flexWrap: 'nowrap',
  },
  journeyStep: { alignItems: 'center', width: 58, flexShrink: 1 },
  journeyDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  journeyDotActive: {
    borderColor: COLORS.accent,
    backgroundColor: 'rgba(201,168,76,0.15)',
  },
  journeyDotDone: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accent,
  },
  journeyDotInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.accent,
  },
  journeyLabel: {
    marginTop: 6,
    fontSize: 11,
    color: COLORS.textTertiary,
    fontFamily: FONTS.bodyMedium,
    textAlign: 'center',
  },
  journeyLabelActive: { color: COLORS.textPrimary },
  journeyBar: {
    flex: 1,
    height: 2,
    backgroundColor: COLORS.borderLight,
    marginHorizontal: 2,
    marginBottom: 22,
  },
  journeyBarDone: { backgroundColor: COLORS.accent },

  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  bannerDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  bannerTitle: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13,
    letterSpacing: 1,
  },
  bannerBody: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },

  card: {
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
  },
  couple: {
    fontFamily: FONTS.heading,
    fontSize: 22,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  metaLine: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },

  sectionLabel: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    letterSpacing: 1.2,
    fontSize: 12.5,
    marginBottom: 12,
  },
  sectionLabelSmall: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    letterSpacing: 1.2,
    fontSize: 10,
    marginBottom: 8,
  },

  quoteTotal: {
    fontFamily: FONTS.heading,
    fontSize: 32,
    color: COLORS.accent,
    marginBottom: 4,
  },
  quoteVersion: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 12,
    marginBottom: 14,
  },
  quoteNotes: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  quoteNotesText: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
  },

  lockHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    justifyContent: 'center',
    marginTop: 10,
  },
  lockHintText: {
    fontFamily: FONTS.body,
    fontSize: 11,
    color: COLORS.textSecondary,
  },

  lockedList: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  lockedLabel: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },

  valueCard: {
    borderColor: 'rgba(201,168,76,0.25)',
    backgroundColor: 'rgba(201,168,76,0.05)',
  },
  valueBig: {
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    fontSize: 18,
    marginBottom: 12,
  },
  valueList: { gap: 8 },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  valueText: {
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    fontSize: 13,
  },

  welcomeCard: {
    borderColor: 'rgba(201,168,76,0.35)',
    backgroundColor: 'rgba(201,168,76,0.08)',
  },
  welcomeEyebrow: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
    fontSize: 10,
    letterSpacing: 1.8,
    marginBottom: 4,
  },
  welcomeTitle: {
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    fontSize: 22,
    marginBottom: 4,
  },
  welcomeSub: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 13,
  },

  payRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  payRowLabel: { fontFamily: FONTS.body, color: COLORS.textSecondary, fontSize: 13 },
  payRowValue: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    fontSize: 13,
  },
  instRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  instTitle: { fontFamily: FONTS.bodyMedium, color: COLORS.textPrimary, fontSize: 13 },
  instSub: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  instStatus: { fontFamily: FONTS.bodySemiBold, fontSize: 12, color: COLORS.textSecondary },
  payBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  payBtnText: { color: COLORS.bg, fontFamily: FONTS.bodySemiBold, fontSize: 12 },

  mutedNote: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 13,
    fontStyle: 'italic',
  },

  eventCard: {
    backgroundColor: COLORS.bgElevated,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  eventToggle: {
    marginBottom: 0,
  },
  eventBody: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  eventHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  eventName: {
    flex: 1,
    flexShrink: 1,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    fontSize: 15,
    lineHeight: 21,
  },
  eventStatusRow: {
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  eventStatusPill: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
    fontSize: 10,
    letterSpacing: 1,
    backgroundColor: 'rgba(201,168,76,0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
  },
  eventMeta: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 12,
    marginBottom: 2,
  },

  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(16,185,129,0.10)',
    borderColor: 'rgba(16,185,129,0.30)',
    borderWidth: 1,
    borderRadius: 10,
  },
  livePulse: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.success,
  },
  liveText: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.success,
    fontSize: 11,
    letterSpacing: 0.5,
  },

  sideTabs: { flexDirection: 'row', gap: 8, marginVertical: 10 },
  sideTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sideTabActive: {
    backgroundColor: 'rgba(201,168,76,0.12)',
    borderColor: 'rgba(201,168,76,0.4)',
  },
  sideTabText: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  sideTabTextActive: { color: COLORS.accent },

  eventProgressBlock: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  eventProgressLabel: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    letterSpacing: 1.2,
    fontSize: 10,
    marginBottom: 10,
  },
  feedbackThanks: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 13,
    color: '#10B981',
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
    marginBottom: 4,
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
  teamName: { fontFamily: FONTS.bodyMedium, color: COLORS.textPrimary, fontSize: 13 },
  teamRole: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 1,
  },

  deliverGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  deliverChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
  },
  deliverLabel: { fontFamily: FONTS.bodyMedium, fontSize: 12 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.bgCard,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
  },
  modalTitle: {
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    fontSize: 18,
    marginBottom: 6,
  },
  modalSubtitle: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 13,
    marginBottom: 12,
  },
  modalInput: {
    backgroundColor: COLORS.bgElevated,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    borderRadius: 12,
    padding: 12,
    minHeight: 100,
    textAlignVertical: 'top',
    marginBottom: 14,
  },
  modalActions: { flexDirection: 'row' },
});

function QuoteDetails({ wedding }: { wedding: WeddingDocument }) {
  const quote = wedding.quotation;
  if (!quote || quote.totalAmount == null || quote.status === 'draft') return null;
  const sentAt = quote.sentAt?.toDate?.();
  return (
    <View>
      <Text style={styles.sectionLabel}>YOUR QUOTATION</Text>
      {sentAt ? <Text style={styles.quoteVersion}>Sent on {formatDate(sentAt)}</Text> : null}
      {(quote.lineItems ?? []).map((item, index) => (
        <View key={index} style={styles.previewEvent}>
          <Text style={styles.previewEventName}>{item.label}</Text>
          <Text style={styles.previewEventMeta}>{formatPrice(item.amount)}</Text>
        </View>
      ))}
      <Text style={styles.quoteTotal}>{formatPrice(quote.totalAmount)}</Text>
      {!!quote.notes && <Text style={styles.quoteNotesText}>{quote.notes}</Text>}
    </View>
  );
}

/** Accepted quotation, folded away so it does not crowd the dashboard. */
function CollapsibleQuote({ wedding }: { wedding: WeddingDocument }) {
  const [open, setOpen] = useState(false);
  const quote = wedding.quotation;
  if (!quote || quote.totalAmount == null || quote.status === 'draft') return null;
  return (
    <View style={styles.card}>
      <TouchableOpacity
        onPress={() => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Text style={[styles.sectionLabel, { marginBottom: 0 }]}>
          QUOTATION · {formatPrice(quote.totalAmount)}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={COLORS.textSecondary} />
      </TouchableOpacity>
      {open && (
        <View style={{ marginTop: 12 }}>
          <QuoteDetails wedding={wedding} />
        </View>
      )}
    </View>
  );
}
