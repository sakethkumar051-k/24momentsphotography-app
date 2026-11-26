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
import { callFn, userErrorMessage } from '../../../../lib/callFn';
import { openStudioPdf } from '../../../../lib/studio-pdf';

import { db } from '../../../../lib/firebase';
import { useAuth } from '../../../../hooks/useAuth';
import {
  COLORS,
  FONTS,
  MAX_FONT_SCALE,
  RADIUS,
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
  HelpCard,
} from '../../../../components/ui';
import ProgressBar from '../../../../components/ui/ProgressBar';
import SectionTitle from '../../../../components/ui/SectionTitle';
import DetailRow from '../../../../components/ui/DetailRow';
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
    <View style={styles.errorIcon}>
      <Ionicons name="cloud-offline-outline" size={26} color={COLORS.textPrimary} />
    </View>
    <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{loadError || 'Wedding unavailable.'}</Text>
    <GoldButton title="Try again" onPress={() => setRetry(value => value + 1)} style={{ alignSelf: 'stretch' }} />
    <OutlineButton title="Go back" onPress={() => router.back()} style={{ alignSelf: 'stretch' }} />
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
      const msg = userErrorMessage(err, 'Could not accept');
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
        title="Your wedding"
        onBack={() => router.back()}
        rightAction={
          <TouchableOpacity
            onPress={() => router.push(`/(customer)/wedding/${wedding.id}/chat` as never)}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={styles.headerIconBtn}
            accessibilityRole="button"
            accessibilityLabel="Open studio chat"
          >
            <Ionicons name="chatbubble-ellipses-outline" size={20} color={COLORS.textPrimary} />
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
        {(eventsError || installmentsError) && (
          <View style={styles.inlineError}>
            <Ionicons name="cloud-offline-outline" size={20} color={COLORS.error} />
            <Text style={styles.inlineErrorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {eventsError ? 'Could not load functions. ' : ''}
              {installmentsError ? 'Could not load payment details.' : ''}
            </Text>
            <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} />
          </View>
        )}
        {!unlocked && (
          <>
            <WeddingHero wedding={wedding} />
            <JourneyTimeline status={wedding.status} />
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

      {/* Change request sheet */}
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
            <View style={styles.modalGrabber} />
            <Text style={styles.modalTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Request changes
            </Text>
            <Text style={styles.modalSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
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
              maxFontSizeMultiplier={MAX_FONT_SCALE}
            />
            <View style={styles.modalActions}>
              <OutlineButton
                title="Cancel"
                onPress={() => setChangeRequestVisible(false)}
                style={{ flex: 1 }}
              />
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

/** Small tonal status pill for the wedding as a whole. */
function WeddingStatusChip({ status }: { status: WeddingDocument['status'] }) {
  const color = WEDDING_STATUS_COLORS[status] ?? COLORS.textSecondary;
  const label = customerWeddingStatusLabel(status, WEDDING_STATUS_LABELS[status]);
  return (
    <View style={[styles.chip, { backgroundColor: `${color}24` }]} accessibilityLabel={`Status: ${label}`}>
      <Text style={[styles.chipText, { color }]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {label}
      </Text>
    </View>
  );
}

/** Wedding title card: couple, date, place, status and countdown. */
function WeddingHero({ wedding }: { wedding: WeddingDocument }) {
  const date = wedding.weddingDate?.toDate?.() ?? null;
  const days = calendarDaysUntil(date);
  return (
    <View style={styles.hero}>
      <View style={styles.heroTop}>
        {wedding.status ? <WeddingStatusChip status={wedding.status} /> : <View />}
        {days !== null && (
          <View style={styles.countdownPill}>
            <Text style={styles.countdownText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {days > 0 ? `${days} ${days === 1 ? 'day' : 'days'} to go` : days === 0 ? 'Today' : 'Past'}
            </Text>
          </View>
        )}
      </View>
      <Text style={styles.heroCouple} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {wedding.brideName} & {wedding.groomName}
      </Text>
      <View style={styles.heroMetaRow}>
        <Ionicons name="calendar-outline" size={17} color={COLORS.textSecondary} />
        <Text style={styles.heroMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {date ? formatDate(date) : 'Date to be confirmed'}
        </Text>
      </View>
      {!!wedding.primaryLocation && (
        <TouchableOpacity
          onPress={() => openMaps(wedding.primaryLocation)}
          accessibilityRole="button"
          accessibilityLabel="Open venue in maps"
          style={styles.heroMetaRow}
        >
          <Ionicons name="location-outline" size={17} color={COLORS.textSecondary} />
          <Text style={[styles.heroMeta, styles.heroPlace]} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {wedding.primaryLocation}
          </Text>
          <Ionicons name="open-outline" size={15} color={COLORS.textTertiary} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const JOURNEY_STEPS: {
  key: WeddingDocument['status'];
  label: string;
}[] = [
  { key: 'inquiry', label: 'Enquiry' },
  { key: 'quotation_sent', label: 'Price quote' },
  { key: 'advance_pending', label: 'Booking amount' },
  { key: 'active', label: 'Confirmed' },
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

/** Thin progress bar + "Step N of 5 · Name" instead of a row of dots. */
function JourneyTimeline({ status }: { status: WeddingDocument['status'] }) {
  if (status === 'cancelled') return null;
  const current = journeyIndex(status);
  return (
    <ProgressBar
      step={current + 1}
      total={JOURNEY_STEPS.length}
      label={JOURNEY_STEPS[current].label}
      style={styles.journey}
    />
  );
}

const STATUS_MESSAGES: Record<WeddingDocument['status'], string> = {
  inquiry: 'We\'ll send your price within 24 hours. Nothing to pay now.',
  quotation_sent: 'Your price is ready — review and accept below.',
  quotation_accepted: 'Price accepted. We will tell you the booking amount next.',
  advance_pending: 'Pay the booking amount to the studio by UPI or cash to confirm your dates.',
  active: 'Date confirmed. Open Bride and Groom to see each team.',
  completed: 'Functions are done. Photos and album are in progress.',
  delivered: 'Photos, videos, and album are with you.',
  cancelled: 'This booking is cancelled. Call us if this is a mistake.',
};

/** Calm "what happens now" card when there is nothing for the couple to do. */
function StatusBanner({ status }: { status: WeddingDocument['status'] }) {
  const label = customerWeddingStatusLabel(status, WEDDING_STATUS_LABELS[status]);
  const cancelled = status === 'cancelled';
  return (
    <View style={[styles.card, styles.statusCard]}>
      <View style={styles.statusIcon}>
        <Ionicons
          name={cancelled ? 'close-circle-outline' : 'time-outline'}
          size={20}
          color={cancelled ? COLORS.error : COLORS.textPrimary}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.statusTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
        <Text style={styles.statusBody} maxFontSizeMultiplier={MAX_FONT_SCALE}>{STATUS_MESSAGES[status]}</Text>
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
  const advanceDue =
    (wedding.status === 'advance_pending' || wedding.advance?.status === 'requested') &&
    wedding.advance?.amount != null;
  const preview =
    events.length > 0
      ? events.map((e) => ({
          key: e.id,
          name: e.customLabel || WEDDING_EVENT_FULL_LABELS[e.eventType],
          icon: WEDDING_EVENT_ICONS[e.eventType],
          date: e.eventDate?.toDate?.() ?? null,
          location: e.location,
          serviceRequirements: e.serviceRequirements,
          coverageSide: e.coverageSide,
        }))
      : (wedding.requestedEvents ?? []).map((e, i) => ({
          key: `${e.eventType}-${i}`,
          name: e.customLabel || WEDDING_EVENT_FULL_LABELS[e.eventType],
          icon: WEDDING_EVENT_ICONS[e.eventType],
          date: e.eventDate?.toDate?.() ?? null,
          location: e.location,
          serviceRequirements: e.serviceRequirements,
          coverageSide: e.coverageSide,
        }));
  return (
    <>
      {/* The one next-step card: the price sits right next to the decision buttons */}
      {awaitingDecision && (
        <View style={[styles.card, styles.nextCard]}>
          <NextLabel text="Next step · Review your price" />
          <QuoteDetails wedding={wedding} />
          <View style={{ height: 18 }} />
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

      {!awaitingDecision && advanceDue && wedding.advance?.amount != null && (
        <View style={[styles.card, styles.nextCard]}>
          <NextLabel text="Next step · Pay booking amount" />
          <Text style={styles.nextAmount} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {formatPrice(wedding.advance.amount)}
          </Text>
          <Text style={styles.nextBody} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Pay the studio directly by UPI or cash to confirm your dates — we&apos;ll mark it here once received.
          </Text>
          <StudioUpiDetails />
        </View>
      )}

      {!awaitingDecision && !advanceDue && <StatusBanner status={wedding.status} />}

      <SectionTitle
        title="Your functions"
        subtitle="Team names appear 48 hours before each function, once your booking amount is received."
        style={styles.sectionGap}
      />
      <View style={[styles.card, styles.listCard]}>
        {preview.length === 0 ? (
          <Text style={[styles.mutedNote, styles.listEmpty]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Function names appear here once the studio saves your dates.
          </Text>
        ) : (
          preview.map((ev, index) => (
            <View key={ev.key} style={[styles.previewEvent, index > 0 && styles.rowDivider]}>
              <View style={styles.iconTile}>
                <Ionicons
                  name={(ev.icon as keyof typeof Ionicons.glyphMap) || 'calendar-outline'}
                  size={19}
                  color={COLORS.textPrimary}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.previewEventName} maxFontSizeMultiplier={MAX_FONT_SCALE}>{ev.name}</Text>
                <Text style={styles.previewEventMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {ev.date ? formatDate(ev.date) : 'Date to be confirmed'}
                  {ev.location ? ` · ${ev.location}` : ''}
                </Text>
                <Text style={styles.previewEventMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {requirementsSummary(ev.serviceRequirements)}{ev.coverageSide ? ` · ${ev.coverageSide} side` : ''}
                </Text>
              </View>
            </View>
          ))
        )}
      </View>

      {!awaitingDecision && <CollapsibleQuote wedding={wedding} />}

      {/* What every wedding package includes */}
      <View style={styles.card}>
        <Text style={styles.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Dedicated team for every function
        </Text>
        <View style={styles.valueList}>
          {[
            'Separate team per event',
            'Bride and groom side coverage',
            'Live shoot-day progress',
            'Photo & video deliverables',
          ].map((t) => (
            <View key={t} style={styles.valueRow}>
              <Ionicons name="checkmark" size={18} color={COLORS.success} />
              <Text style={styles.valueText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{t}</Text>
            </View>
          ))}
        </View>
      </View>
    </>
  );
}

function NextLabel({ text }: { text: string }) {
  return (
    <View style={styles.nextLabelRow}>
      <Ionicons name="arrow-forward-circle" size={18} color={COLORS.accent} />
      <Text style={styles.nextLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{text}</Text>
    </View>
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

  return (
    <>
      <WeddingHero wedding={wedding} />

      {(wedding.brideSideContact || wedding.groomSideContact) && (
        <View style={[styles.card, styles.listCard]}>
          {!!wedding.brideSideContact && (
            <DetailRow label="Bride family" value={wedding.brideSideContact} divider={false} />
          )}
          {!!wedding.groomSideContact && (
            <DetailRow
              label="Groom family"
              value={wedding.groomSideContact}
              divider={!!wedding.brideSideContact}
            />
          )}
        </View>
      )}

      <View style={styles.viewAsRow}>
        <Text style={styles.viewAsHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>Viewing as</Text>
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
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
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
              <Text
                style={[styles.dashTabText, on && styles.dashTabTextOn]}
                numberOfLines={1}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
              >
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {tab === 'now' && (
        <>
          <View style={[styles.card, styles.nextCard]}>
            <NextLabel text="Right now" />
            <Text style={styles.nowTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{happening.title}</Text>
            <Text style={styles.nextBody} maxFontSizeMultiplier={MAX_FONT_SCALE}>{happening.body}</Text>
          </View>
          <SectionTitle title="Functions" style={styles.sectionGap} />
          {events.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.mutedNote} maxFontSizeMultiplier={MAX_FONT_SCALE}>No events yet.</Text>
            </View>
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
          <OutlineButton
            title="Message the studio"
            icon="chatbubbles-outline"
            style={{ marginTop: 4 }}
            onPress={() =>
              globalRouter.push(
                `/(customer)/wedding/${wedding.id}/chat` as never,
              )
            }
          />
        </>
      )}

      {(tab === 'bride' || tab === 'groom') && (
        <>
          <SectionTitle
            title={tab === 'bride' ? 'Bride side team' : 'Groom side team'}
            subtitle={`Same login for both families. This tab is only ${tab === 'bride' ? wedding.brideName : wedding.groomName}'s crew and coverage.`}
          />
          {events.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.mutedNote} maxFontSizeMultiplier={MAX_FONT_SCALE}>No events yet.</Text>
            </View>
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
        </>
      )}

      {tab === 'album' && (
        <>
          <View style={styles.card}>
            <Text style={styles.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>In your package</Text>
            <View style={styles.deliverGrid}>
              {(
                [
                  ['photos', 'Photos', 'camera-outline'],
                  ['videos', 'Videos', 'videocam-outline'],
                  ['album', 'Album', 'book-outline'],
                  ['droneShots', 'Drone', 'paper-plane-outline'],
                  ['cinematicFilm', 'Cinematic', 'film-outline'],
                ] as const
              ).map(([key, label, icon]) => {
                const on = !!wedding.deliverables?.[key];
                return (
                  <View
                    key={key}
                    style={[styles.deliverChip, on && styles.deliverChipOn]}
                    accessibilityLabel={`${label}: ${on ? 'included' : 'not included'}`}
                  >
                    <Ionicons
                      name={(on ? 'checkmark-circle' : icon) as keyof typeof Ionicons.glyphMap}
                      size={17}
                      color={on ? COLORS.success : COLORS.textTertiary}
                    />
                    <Text
                      style={[
                        styles.deliverLabel,
                        { color: on ? COLORS.textPrimary : COLORS.textTertiary },
                      ]}
                      maxFontSizeMultiplier={MAX_FONT_SCALE}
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
              <Text style={styles.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {ev.customLabel || WEDDING_EVENT_FULL_LABELS[ev.eventType]}
              </Text>
              <Text style={[styles.mutedNote, { marginTop: -6 }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {ALBUM_STAGE_LABELS[ev.album?.stage ?? 'not_started']}
              </Text>
              <View style={{ height: 14 }} />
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
                <Text style={styles.mutedNote} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  No album or disk tracking on this function yet.
                </Text>
              )}
            </View>
          ))}
          {events.length === 0 && (
            <View style={styles.card}>
              <Text style={styles.mutedNote} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                Album status appears here when the studio updates it.
              </Text>
            </View>
          )}
        </>
      )}

      {tab === 'pay' && (
        <View style={styles.card}>
          <Text style={styles.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Payments</Text>
          <ProgressBar
            step={total > 0 ? Math.round((Math.min(paid, total) / total) * 100) : 0}
            total={100}
            hideCaption
            color={COLORS.success}
            style={{ marginBottom: 6 }}
          />
          <DetailRow label="Total package" value={formatPrice(total)} divider={false} />
          <DetailRow label="Paid" value={formatPrice(paid)} valueColor={COLORS.success} />
          <DetailRow label="Remaining" value={formatPrice(remaining)} strong />
          {installments.length > 0 && (
            <View style={{ marginTop: 18 }}>
              <Text style={styles.subTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Installments</Text>
              {installments.map((inst, index) => (
                <View key={inst.id} style={[styles.instRow, index > 0 && styles.rowDivider]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.instTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      Installment {inst.installmentNumber}
                    </Text>
                    <Text style={styles.instSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {formatPrice(inst.amount)}
                      {inst.dueDate?.toDate
                        ? ` · due ${formatDate(inst.dueDate.toDate())}`
                        : ''}
                    </Text>
                  </View>
                  {inst.status === 'paid' ? (
                    <InstChip label="Paid" color={COLORS.success} />
                  ) : inst.status === 'requested' ? (
                    <InstChip label="Due now" color={COLORS.warning} />
                  ) : (
                    <InstChip label="Pending" color={COLORS.textSecondary} />
                  )}
                </View>
              ))}
            </View>
          )}
          {paymentDue && (
            <>
              <Text style={[styles.mutedNote, { marginTop: 14 }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                Pay the studio directly by UPI or cash — we&apos;ll mark it here once received.
              </Text>
              <StudioUpiDetails />
            </>
          )}
          {paid > 0 && (
            <>
              <View style={{ height: 16 }} />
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

function InstChip({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.chip, { backgroundColor: `${color}24` }]}>
      <Text style={[styles.chipText, { color }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
    </View>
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
  const live = event.status === 'in_progress';
  const name = event.customLabel || WEDDING_EVENT_FULL_LABELS[event.eventType];

  return (
    <View style={[styles.card, styles.eventCard]}>
      <TouchableOpacity
        onPress={onToggle}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${WEDDING_EVENT_STATUS_LABELS[event.status]}`}
        accessibilityState={{ expanded }}
        style={styles.eventToggle}
      >
        <View style={[styles.iconTile, live && styles.iconTileLive]}>
          <Ionicons name={iconName} size={19} color={live ? COLORS.accent : COLORS.textPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.eventName} maxFontSizeMultiplier={MAX_FONT_SCALE}>{name}</Text>
          <Text style={styles.eventMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {date ? formatDate(date) : 'Date not fixed'}
            {event.startTime && event.endTime ? ` · ${event.startTime}–${event.endTime}` : ''}
          </Text>
          {!!event.location && (
            <Text style={styles.eventMeta} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {event.location}
            </Text>
          )}
          <Text style={styles.eventMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {requirementsSummary(event.serviceRequirements)}{event.coverageSide ? ` · ${event.coverageSide} side` : ''}
          </Text>
          <View style={styles.eventStatusRow}>
            <InstChip
              label={WEDDING_EVENT_STATUS_LABELS[event.status]}
              color={live ? COLORS.success : COLORS.textSecondary}
            />
          </View>
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={20}
          color={COLORS.textTertiary}
        />
      </TouchableOpacity>

      {expanded && (
        <View style={styles.eventBody}>
          {live && (
            <View style={styles.liveRow}>
              <View style={styles.livePulse} />
              <Text style={styles.liveText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                Live · your team is on location
              </Text>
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
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.sideTabText,
                      active && styles.sideTabTextActive,
                    ]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                  >
                    {s === 'bride' ? 'Bride side' : 'Groom side'}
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
                <Text style={styles.mutedNote} maxFontSizeMultiplier={MAX_FONT_SCALE}>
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
                <Text style={styles.mutedNote} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  The studio has not assigned this side yet.
                </Text>
              );
            }
            return null;
          })() || (
            <View>
              {sideData.teamLeadId && (
                <TeamRow
                  role="Team lead"
                  name={sideData.teamLeadName || 'Team lead'}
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
              <Text style={styles.subTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Live progress</Text>
              <LiveProgressTimeline progress={event.progress} />
            </View>
          )}

          {hoursUntil(date ?? null) != null &&
            (hoursUntil(date ?? null) as number) <= 48 &&
            (sideData.teamLeadId ||
            sideData.photographerIds.length > 0 ||
            sideData.videographerIds.length > 0) && (
            <View style={styles.eventProgressBlock}>
              <Text style={styles.subTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Crew contact</Text>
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
              <Text style={styles.subTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>After the event</Text>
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
              <Text style={styles.subTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Your feedback</Text>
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
            <View style={[styles.eventProgressBlock, styles.thanksRow]}>
              <Ionicons name="checkmark-circle" size={18} color={COLORS.success} />
              <Text style={styles.feedbackThanks} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                Thanks for your feedback!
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
}: {
  role: string;
  name: string;
}) {
  return (
    <View style={styles.teamRow}>
      <View style={styles.teamAvatar}>
        <Text style={styles.teamAvatarText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {(name.match(/^\S/) ?? 'T')[0].toUpperCase()}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.teamName} maxFontSizeMultiplier={MAX_FONT_SCALE}>{name}</Text>
        <Text style={styles.teamRole} maxFontSizeMultiplier={MAX_FONT_SCALE}>{role}</Text>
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
    paddingHorizontal: 24,
    gap: 12,
  },
  errorIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  errorText: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodyMedium,
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center',
    marginBottom: 8,
  },
  scroll: { padding: 20, paddingBottom: 60 },
  helpBlock: { marginTop: 16 },
  headerIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineError: {
    gap: 12,
    padding: 16,
    marginBottom: 12,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.errorBg,
  },
  inlineErrorText: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 15,
    lineHeight: 21,
  },
  sectionGap: { marginTop: 16 },

  // Hero
  hero: {
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    padding: 20,
    marginBottom: 12,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  heroCouple: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.heading,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.5,
    marginBottom: 12,
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 30,
  },
  heroMeta: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
    fontSize: 15.5,
  },
  heroPlace: { flex: 1, color: COLORS.textPrimary },
  countdownPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: COLORS.bgElevated,
  },
  countdownText: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13,
  },
  chip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  chipText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
  },

  journey: {
    marginBottom: 16,
    paddingHorizontal: 2,
  },

  // Cards
  card: {
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    padding: 18,
    marginBottom: 12,
  },
  listCard: { paddingVertical: 4 },
  listEmpty: { paddingVertical: 14 },
  nextCard: {
    backgroundColor: COLORS.accentBg,
    borderColor: 'rgba(201,168,76,0.18)',
    padding: 20,
  },
  nextLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  nextLabel: {
    flex: 1,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13.5,
    color: COLORS.accent,
  },
  nextAmount: {
    fontFamily: FONTS.heading,
    fontSize: 30,
    letterSpacing: -0.5,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  nextBody: {
    marginTop: 6,
    fontFamily: FONTS.body,
    fontSize: 15.5,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  nowTitle: {
    fontFamily: FONTS.heading,
    fontSize: 22,
    letterSpacing: -0.3,
    color: COLORS.textPrimary,
  },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  statusIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  statusBody: {
    marginTop: 4,
    fontFamily: FONTS.body,
    fontSize: 15,
    lineHeight: 21,
    color: COLORS.textSecondary,
  },
  cardTitle: {
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    fontSize: 17,
    marginBottom: 12,
  },
  subTitle: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    fontSize: 15,
    marginBottom: 10,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTileLive: { backgroundColor: COLORS.accentBg },

  previewEvent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 14,
  },
  previewEventName: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  previewEventMeta: {
    marginTop: 3,
    fontFamily: FONTS.body,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },

  quoteSent: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 14,
    marginBottom: 4,
  },
  quoteNotesText: {
    marginTop: 12,
    fontFamily: FONTS.body,
    fontSize: 14.5,
    color: COLORS.textSecondary,
    lineHeight: 21,
  },
  quoteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    gap: 12,
  },
  quoteHeaderTitle: {
    flex: 1,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    fontSize: 17,
  },
  quoteHeaderPrice: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    fontSize: 15.5,
  },

  valueList: { gap: 10 },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  valueText: {
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    fontSize: 15,
  },

  viewAsRow: {
    marginBottom: 14,
    gap: 8,
  },
  viewAsHint: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  viewAsPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  viewAsPill: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: COLORS.bgElevated,
    justifyContent: 'center',
    maxWidth: 160,
  },
  viewAsPillOn: {
    backgroundColor: COLORS.textPrimary,
  },
  viewAsPillText: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 14.5,
    color: COLORS.textSecondary,
  },
  viewAsPillTextOn: {
    color: COLORS.bg,
    fontFamily: FONTS.bodySemiBold,
  },
  // Segmented control
  dashTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.bgElevated,
    borderRadius: RADIUS.md,
    padding: 4,
    marginBottom: 16,
    gap: 2,
  },
  dashTab: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  dashTabOn: {
    backgroundColor: COLORS.bgElevatedHi,
  },
  dashTabText: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  dashTabTextOn: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
  },

  instRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  instTitle: { fontFamily: FONTS.bodyMedium, color: COLORS.textPrimary, fontSize: 15 },
  instSub: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 14,
    marginTop: 2,
  },

  mutedNote: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 14.5,
    lineHeight: 21,
  },

  eventCard: { padding: 16 },
  eventToggle: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  eventBody: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  eventName: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
    fontSize: 16,
    lineHeight: 22,
    marginBottom: 2,
  },
  eventStatusRow: {
    flexDirection: 'row',
    marginTop: 8,
  },
  eventMeta: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },

  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: COLORS.successBg,
    borderRadius: 12,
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
    fontSize: 14,
  },

  sideTabs: {
    flexDirection: 'row',
    gap: 4,
    marginBottom: 12,
    padding: 4,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgElevated,
  },
  sideTab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  sideTabActive: {
    backgroundColor: COLORS.bgElevatedHi,
  },
  sideTabText: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 14.5,
    color: COLORS.textSecondary,
  },
  sideTabTextActive: { color: COLORS.textPrimary, fontFamily: FONTS.bodySemiBold },

  eventProgressBlock: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  thanksRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  feedbackThanks: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 15,
    color: COLORS.success,
  },
  teamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  teamAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  teamAvatarText: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15,
  },
  teamName: { fontFamily: FONTS.bodySemiBold, color: COLORS.textPrimary, fontSize: 15.5 },
  teamRole: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 13.5,
    marginTop: 1,
  },

  deliverGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  deliverChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  deliverChipOn: {
    backgroundColor: COLORS.bgElevated,
    borderColor: COLORS.bgElevated,
  },
  deliverLabel: { fontFamily: FONTS.bodyMedium, fontSize: 14 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.bgOverlay,
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: COLORS.bgCard,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    padding: 20,
    paddingBottom: 32,
  },
  modalGrabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.borderStrong,
    marginBottom: 16,
  },
  modalTitle: {
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    fontSize: 21,
    marginBottom: 6,
  },
  modalSubtitle: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 15,
    lineHeight: 21,
    marginBottom: 14,
  },
  modalInput: {
    backgroundColor: COLORS.bgElevated,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 16,
    borderRadius: RADIUS.md,
    padding: 14,
    minHeight: 110,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  modalActions: { flexDirection: 'row', gap: 10 },
});

function QuoteDetails({ wedding }: { wedding: WeddingDocument }) {
  const quote = wedding.quotation;
  if (!quote || quote.totalAmount == null || quote.status === 'draft') return null;
  const sentAt = quote.sentAt?.toDate?.();
  return (
    <View>
      {sentAt ? (
        <Text style={styles.quoteSent} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Sent on {formatDate(sentAt)}
        </Text>
      ) : null}
      {(quote.lineItems ?? []).map((item, index) => (
        <DetailRow key={index} label={item.label} value={formatPrice(item.amount)} divider={index > 0} />
      ))}
      <DetailRow label="Total" value={formatPrice(quote.totalAmount)} strong />
      {!!quote.notes && (
        <Text style={styles.quoteNotesText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{quote.notes}</Text>
      )}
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
        accessibilityLabel={`Your quotation, ${formatPrice(quote.totalAmount)}`}
        accessibilityState={{ expanded: open }}
        style={styles.quoteHeader}
      >
        <Text style={styles.quoteHeaderTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Your quotation</Text>
        <Text style={styles.quoteHeaderPrice} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {formatPrice(quote.totalAmount)}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={COLORS.textTertiary} />
      </TouchableOpacity>
      {open && (
        <View style={{ marginTop: 8 }}>
          <QuoteDetails wedding={wedding} />
        </View>
      )}
    </View>
  );
}
