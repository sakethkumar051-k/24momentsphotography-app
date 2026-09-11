import React, { useEffect, useState, useCallback, useRef } from 'react';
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
  addDoc,
  serverTimestamp,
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
} from '../../../../types';
import { log } from '@/lib/log';

export default function WeddingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [wedding, setWedding] = useState<WeddingDocument | null>(null);
  const [events, setEvents] = useState<WeddingEventDocument[]>([]);
  const [installments, setInstallments] = useState<InstallmentDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [acceptingQuote, setAcceptingQuote] = useState(false);
  const [changeRequestVisible, setChangeRequestVisible] = useState(false);
  const [changeRequestText, setChangeRequestText] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const unsub = onSnapshot(
      doc(db, 'weddings', id),
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setWedding({ id: snap.id, ...snap.data() } as WeddingDocument);
        } else {
          Alert.alert('Not found', 'Wedding not found');
          router.back();
        }
        setLoading(false);
      },
      (err) => {
        if (cancelled) return;
        log.warn('wedding listener error', err);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [id, router]);

  // Events and installments are one-shot reads (the wedding doc itself is
  // live). Kept in a callable so pull-to-refresh can actually refetch them
  // rather than just spinning.
  const advancePaid = wedding?.advance.status === 'paid';

  const loadDetails = useCallback(async () => {
    if (!id) return;
    if (!advancePaid) {
      // Rules keep the events subcollection closed until the advance settles.
      setEvents([]);
      setInstallments([]);
      return;
    }
    const [eventsResult, installmentsResult] = await Promise.allSettled([
      getDocs(
        query(
          collection(db, 'weddings', id, 'events'),
          orderBy('eventDate', 'asc'),
        ),
      ),
      getDocs(
        query(
          collection(db, 'installments'),
          where('weddingId', '==', id),
          orderBy('installmentNumber', 'asc'),
        ),
      ),
    ]);

    if (eventsResult.status === 'fulfilled') {
      setEvents(
        eventsResult.value.docs.map(
          (d) => ({ id: d.id, ...d.data() } as WeddingEventDocument),
        ),
      );
    } else {
      log.warn('fetch events failed', eventsResult.reason);
    }

    if (installmentsResult.status === 'fulfilled') {
      setInstallments(
        installmentsResult.value.docs.map(
          (d) => ({ id: d.id, ...d.data() } as InstallmentDocument),
        ),
      );
    } else {
      log.warn('fetch installments failed', installmentsResult.reason);
    }
  }, [id, advancePaid]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      Haptics.selectionAsync();
    } catch {
      /* noop */
    }
    try {
      await loadDetails();
    } finally {
      setRefreshing(false);
    }
  }, [loadDetails]);

  if (loading || !wedding) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={COLORS.accent} size="large" />
      </SafeAreaView>
    );
  }

  const unlocked = wedding.advance.status === 'paid';

  async function acceptQuotation() {
    setAcceptingQuote(true);
    try {
      await callFn('acceptQuotation', { weddingId: id });
      Alert.alert('Accepted', 'We\'ll send advance details next.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not accept';
      Alert.alert('Error', msg);
    } finally {
      setAcceptingQuote(false);
    }
  }

  async function sendChangeRequest() {
    if (!user || !id || !changeRequestText.trim()) return;
    setSendingRequest(true);
    try {
      await addDoc(collection(db, 'weddings', id, 'messages'), {
        senderId: user.uid,
        senderRole: 'customer',
        senderName: wedding!.customerName,
        text: changeRequestText.trim(),
        sentAt: serverTimestamp(),
      });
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
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.accent}
          />
        }
      >
        {/* Premium wedding hero */}
        <WeddingHero wedding={wedding} />

        {/* Journey timeline — shows where the wedding stands in the studio flow */}
        <JourneyTimeline status={wedding.status} />

        {/* Status banner */}
        <StatusBanner status={wedding.status} />

        {!unlocked && (
          <LockedView
            wedding={wedding}
            onAcceptQuote={acceptQuotation}
            acceptingQuote={acceptingQuote}
            onRequestChanges={() => setChangeRequestVisible(true)}
          />
        )}

        {unlocked && (
          <UnlockedView
            wedding={wedding}
            events={events}
            installments={installments}
          />
        )}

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
          context={`the wedding of ${wedding.brideName} and ${wedding.groomName}`}
          style={styles.helpBlock}
        />
      </ScrollView>

      {/* Change request modal */}
      <Modal visible={changeRequestVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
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
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ───────────────────────────────────────────────────────────

function WeddingHero({ wedding }: { wedding: WeddingDocument }) {
  const date = wedding.weddingDate?.toDate?.() ?? null;
  const days = date
    ? Math.round((date.getTime() - Date.now()) / 86400000)
    : null;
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
        <Text style={styles.heroEyebrow}>YOUR WEDDING</Text>
        <Text style={styles.heroCouple}>
          {wedding.brideName}{' '}
          <Text style={{ color: COLORS.accent }}>&</Text>{' '}
          {wedding.groomName}
        </Text>
        <Text style={styles.heroDate}>
          {date ? formatDate(date) : 'Date to be confirmed'}
        </Text>
        <Text style={styles.heroLocation}>
          <Ionicons name="location" size={11} color={COLORS.accent} />{' '}
          {wedding.primaryLocation}
        </Text>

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
  { key: 'inquiry', label: 'Inquiry' },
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
  const label = WEDDING_STATUS_LABELS[status];

  const messages: Record<WeddingDocument['status'], string> = {
    inquiry: 'Inquiry submitted. We\'ll send a custom quotation within 24 hours.',
    quotation_sent: 'Your quotation is ready — review and accept below.',
    quotation_accepted: 'Quotation accepted. We\'ll share advance details shortly.',
    advance_pending: 'Pay the photography coverage advance in cash at the studio to confirm your wedding date.',
    active: 'Date confirmed. Event details and crew for each function are below.',
    completed: 'All events complete. Deliverables are in progress.',
    delivered: 'Everything delivered. Thank you!',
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
  onAcceptQuote,
  acceptingQuote,
  onRequestChanges,
}: {
  wedding: WeddingDocument;
  onAcceptQuote: () => void;
  acceptingQuote: boolean;
  onRequestChanges: () => void;
}) {
  return (
    <>
      {/* Quotation card */}
      {wedding.status === 'quotation_sent' && (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>YOUR QUOTATION</Text>
          <Text style={styles.quoteTotal}>
            {formatPrice(wedding.quotation.totalAmount)}
          </Text>
          <Text style={styles.quoteVersion}>
            Version {wedding.quotation.version}
            {wedding.quotation.sentAt?.toDate &&
              ` • sent ${formatDate(wedding.quotation.sentAt.toDate())}`}
          </Text>
          {wedding.quotation.notes ? (
            <View style={styles.quoteNotes}>
              <Text style={styles.quoteNotesText}>
                {wedding.quotation.notes}
              </Text>
            </View>
          ) : null}
          <GoldButton
            title="Accept Quotation"
            onPress={onAcceptQuote}
            loading={acceptingQuote}
            icon="checkmark-circle"
          />
          <View style={{ height: 10 }} />
          <OutlineButton
            title="Request Changes"
            onPress={onRequestChanges}
            icon="chatbubble-ellipses-outline"
          />
        </View>
      )}

      {wedding.status === 'advance_pending' && wedding.advance.amount !== null && (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>ADVANCE PAYMENT</Text>
          <Text style={styles.quoteTotal}>
            {formatPrice(wedding.advance.amount)}
          </Text>
          <Text style={styles.quoteVersion}>
            Bring this amount in cash to the studio to confirm your dates
          </Text>
          <View style={styles.lockHint}>
            <Ionicons
              name="cash-outline"
              size={12}
              color={COLORS.textSecondary}
            />
            <Text style={styles.lockHintText}>
              Pay the studio in cash. There is no online payment in the app.
            </Text>
          </View>
        </View>
      )}

      {/* Locked events preview */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>YOUR EVENTS</Text>
        <View style={styles.lockedList}>
          <Ionicons
            name="lock-closed"
            size={16}
            color={COLORS.textSecondary}
          />
          <Text style={styles.lockedLabel}>
            Team and event details appear after the studio records your cash advance
          </Text>
        </View>
      </View>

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

function UnlockedView({
  wedding,
  events,
  installments,
}: {
  wedding: WeddingDocument;
  events: WeddingEventDocument[];
  installments: InstallmentDocument[];
}) {
  const total = wedding.quotation.totalAmount ?? 0;
  const paidAdvance = wedding.advance.paidAmount ?? 0;
  const paidInstallments = installments
    .filter((i) => i.status === 'paid')
    .reduce((acc, i) => acc + i.amount, 0);
  const paid = paidAdvance + paidInstallments;
  const remaining = Math.max(0, total - paid);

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
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <>
      {/* Welcome */}
      <View style={[styles.card, styles.welcomeCard]}>
        <Text style={styles.welcomeEyebrow}>WELCOME TO YOUR DASHBOARD</Text>
        <Text style={styles.welcomeTitle}>
          {wedding.brideName} & {wedding.groomName}
        </Text>
        <Text style={styles.welcomeSub}>
          {(() => {
            const d = wedding.weddingDate?.toDate?.();
            if (!d) return '';
            const days = Math.round((d.getTime() - Date.now()) / 86400000);
            if (days > 0) return `${days} day${days === 1 ? '' : 's'} until the wedding`;
            if (days === 0) return 'Wedding is today';
            return 'Wedding completed';
          })()}
        </Text>
      </View>

      {/* Payments */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>PAYMENTS</Text>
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
                  <Text
                    style={[styles.instStatus, { color: COLORS.success }]}
                  >
                    Paid
                  </Text>
                ) : inst.status === 'requested' ? (
                  <Text style={styles.instStatus}>Pay in cash</Text>
                ) : (
                  <Text style={styles.instStatus}>Pending</Text>
                )}
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Events timeline */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>YOUR EVENTS</Text>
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

      {/* Deliverables */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>DELIVERABLES</Text>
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
            const on = wedding.deliverables[key];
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

      {/* Studio chat */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>RECEIPTS</Text>
        <Text style={styles.mutedNote}>
          Payment receipts for this wedding.
        </Text>
        <View style={{ height: 10 }} />
        <OutlineButton
          title="Download receipts PDF"
          icon="download-outline"
          loading={receiptLoading}
          onPress={async () => {
            setReceiptLoading(true);
            await openStudioPdf('receipt', {
              parentType: 'wedding',
              parentId: wedding.id,
            });
            setReceiptLoading(false);
          }}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionLabel}>MESSAGE THE STUDIO</Text>
        <Text style={styles.mutedNote}>
          Questions, changes, or coordination — we&apos;re one message away.
        </Text>
        <View style={{ height: 10 }} />
        <OutlineButton
          title="Open Chat"
          onPress={() =>
            globalRouter.push(
              `/(customer)/wedding/${wedding.id}/chat` as never,
            )
          }
          icon="chatbubbles-outline"
        />
      </View>
    </>
  );
}

function EventCard({
  event,
  customerId,
  expanded,
  onToggle,
}: {
  event: WeddingEventDocument;
  customerId: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const [side, setSide] = useState<WeddingSide>('bride');
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const sideData = side === 'bride' ? event.brideSide : event.groomSide;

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
          <Text style={styles.eventName} numberOfLines={1}>
            {event.customLabel || WEDDING_EVENT_FULL_LABELS[event.eventType]}
          </Text>
          <Text style={styles.eventStatusPill}>
            {WEDDING_EVENT_STATUS_LABELS[event.status]}
          </Text>
          <Ionicons
            name={expanded ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={COLORS.textSecondary}
          />
        </View>
        <Text style={styles.eventMeta}>
          {date ? formatDate(date) : '—'} • {event.startTime}–{event.endTime}
        </Text>
        <Text style={styles.eventMeta} numberOfLines={1}>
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

          {sideData.teamLeadId == null &&
          sideData.photographerIds.length === 0 &&
          sideData.videographerIds.length === 0 ? (
            <Text style={styles.mutedNote}>
              Team will be revealed 48 hours before the event
            </Text>
          ) : (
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

          {(sideData.teamLeadId ||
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

          <EventDeliveriesView parentId={`${event.weddingId}__${event.id}`} />

          {(event.album || event.diskDelivery) && (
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
    color: COLORS.accent,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 10,
    letterSpacing: 1.8,
    marginBottom: 6,
  },
  heroCouple: {
    color: '#F5F5F0',
    fontFamily: FONTS.heading,
    fontSize: 28,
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
    color: 'rgba(245,245,240,0.6)',
    fontFamily: FONTS.body,
    fontSize: 12,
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
    color: COLORS.accent,
    fontFamily: FONTS.heading,
    fontSize: 32,
    letterSpacing: -1,
  },
  heroCountdownLabel: {
    color: 'rgba(245,245,240,0.55)',
    fontFamily: FONTS.bodyMedium,
    fontSize: 13,
  },

  journey: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 2,
  },
  journeyStep: { alignItems: 'center', width: 56 },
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
    fontSize: 10,
    color: COLORS.textTertiary,
    fontFamily: FONTS.bodyMedium,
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
    letterSpacing: 1.5,
    fontSize: 10,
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
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    fontSize: 15,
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
