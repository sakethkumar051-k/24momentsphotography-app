import React, { useEffect, useState, useCallback } from 'react';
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

import { db } from '../../../../lib/firebase';
import { isExpoGo } from '../../../../lib/expoRuntime';
import {
  isTestOrderId,
  confirmTestOrder,
  isPayUOrderId,
  payuCheckoutUrl,
  openExternalUrl,
} from '../../../../lib/testGateway';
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
} from '../../../../components/ui';
import { LinearGradient } from 'expo-linear-gradient';
import LiveProgressTimeline from '../../../../components/LiveProgressTimeline';
import CrewContactReveal from '../../../../components/CrewContactReveal';
import LifecycleIndicator from '../../../../components/LifecycleIndicator';
import FeedbackForm from '../../../../components/FeedbackForm';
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
  const [payingAdvance, setPayingAdvance] = useState(false);
  const [changeRequestVisible, setChangeRequestVisible] = useState(false);
  const [changeRequestText, setChangeRequestText] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);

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

  // Fetch events (customer may read once advance paid per rules)
  useEffect(() => {
    if (!id || !wedding) return;
    if (wedding.advance.status !== 'paid') {
      // Still try to load event metadata for preview; rules block most, so
      // we just show placeholder count from what we know.
      setEvents([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'weddings', id, 'events'),
            orderBy('eventDate', 'asc'),
          ),
        );
        if (cancelled) return;
        setEvents(
          snap.docs.map(
            (d) => ({ id: d.id, ...d.data() } as WeddingEventDocument),
          ),
        );
      } catch (err) {
        log.warn('fetch events failed', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, wedding?.advance.status, wedding]);

  useEffect(() => {
    if (!id || !wedding || wedding.advance.status !== 'paid') return;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'installments'),
            where('weddingId', '==', id),
            orderBy('installmentNumber', 'asc'),
          ),
        );
        if (cancelled) return;
        setInstallments(
          snap.docs.map(
            (d) => ({ id: d.id, ...d.data() } as InstallmentDocument),
          ),
        );
      } catch (err) {
        log.warn('fetch installments failed', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, wedding?.advance.status, wedding]);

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

  function payAdvance() {
    if (!wedding || !wedding.advance.amount || !wedding.advance.razorpayOrderId) {
      Alert.alert('Not ready', 'Advance is not ready yet. Please try later.');
      return;
    }
    if (isTestOrderId(wedding.advance.razorpayOrderId)) {
      setPayingAdvance(true);
      confirmTestOrder(wedding.advance.razorpayOrderId)
        .then(() =>
          Alert.alert(
            'Test payment recorded',
            'No real Razorpay creds are configured. Dashboard unlocking.',
          ),
        )
        .catch((err: unknown) => {
          const e = err as { message?: string };
          Alert.alert('Test pay failed', e?.message || 'Could not confirm');
        })
        .finally(() => setPayingAdvance(false));
      return;
    }
    if (isPayUOrderId(wedding.advance.razorpayOrderId)) {
      openExternalUrl(payuCheckoutUrl(wedding.advance.razorpayOrderId)).catch(
        (err: unknown) => {
          const e = err as { message?: string };
          Alert.alert('Could not open PayU', e?.message || 'Try again.');
        },
      );
      return;
    }
    setPayingAdvance(true);
    try {
      const webBase = process.env.EXPO_PUBLIC_PAYMENT_WEB_URL;
      const razorpayKey = process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID;
      const useWeb = Platform.OS === 'ios' || isExpoGo() || !razorpayKey;
      if (useWeb) {
        if (!webBase) {
          Alert.alert(
            'Payment link unavailable',
            'Please contact the studio — the hosted checkout URL is not configured.',
          );
          return;
        }
        Linking.openURL(`${webBase}/wedding/${wedding.id}/advance`);
        return;
      }
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const RazorpayCheckout = require('react-native-razorpay').default;
      RazorpayCheckout.open({
        key: razorpayKey,
        amount: wedding.advance.amount,
        currency: 'INR',
        order_id: wedding.advance.razorpayOrderId,
        name: '24 Moments Photography',
        description: `Wedding advance — ${wedding.brideName} & ${wedding.groomName}`,
        prefill: {
          name: wedding.customerName,
          contact: wedding.customerPhone,
        },
        theme: { color: COLORS.accent },
      })
        .then(() =>
          Alert.alert(
            'Payment submitted',
            'Your payment is being confirmed and should update shortly.',
          ),
        )
        .catch((error: { description?: string; code?: number | string }) => {
          if (error?.code !== 2) {
            Alert.alert(
              'Payment not completed',
              error?.description || 'The payment was not completed.',
            );
          }
        });
    } finally {
      setPayingAdvance(false);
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
            refreshing={false}
            onRefresh={() => {
              try {
                Haptics.selectionAsync();
              } catch {
                /* noop */
              }
            }}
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
            onPayAdvance={payAdvance}
            payingAdvance={payingAdvance}
          />
        )}

        {unlocked && (
          <UnlockedView
            wedding={wedding}
            events={events}
            installments={installments}
            onPayInstallment={(inst) => {
              if (inst.razorpayOrderId && isTestOrderId(inst.razorpayOrderId)) {
                confirmTestOrder(inst.razorpayOrderId)
                  .then(() =>
                    Alert.alert(
                      'Test payment recorded',
                      'Installment marked as paid (test mode).',
                    ),
                  )
                  .catch((err: unknown) => {
                    const e = err as { message?: string };
                    Alert.alert(
                      'Test pay failed',
                      e?.message || 'Could not confirm',
                    );
                  });
                return;
              }
              if (inst.razorpayOrderId && isPayUOrderId(inst.razorpayOrderId)) {
                openExternalUrl(payuCheckoutUrl(inst.razorpayOrderId)).catch(
                  (err: unknown) => {
                    const e = err as { message?: string };
                    Alert.alert(
                      'Could not open PayU',
                      e?.message || 'Try again.',
                    );
                  },
                );
                return;
              }
              const webBase = process.env.EXPO_PUBLIC_PAYMENT_WEB_URL;
              if (Platform.OS === 'ios' || isExpoGo() || !process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID) {
                if (!webBase) {
                  Alert.alert(
                    'Payment link unavailable',
                    'Hosted checkout URL not configured',
                  );
                  return;
                }
                Linking.openURL(
                  `${webBase}/wedding/${wedding.id}/installment/${inst.id}`,
                );
                return;
              }
              // eslint-disable-next-line @typescript-eslint/no-require-imports
              const RazorpayCheckout = require('react-native-razorpay').default;
              RazorpayCheckout.open({
                key: process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID,
                amount: inst.amount,
                currency: 'INR',
                order_id: inst.razorpayOrderId,
                name: '24 Moments Photography',
                description: `Installment ${inst.installmentNumber}`,
                prefill: {
                  name: wedding.customerName,
                  contact: wedding.customerPhone,
                },
                theme: { color: COLORS.accent },
              }).catch(() => {});
            }}
          />
        )}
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
    advance_pending: 'Pay the advance to unlock your full dashboard.',
    active: 'Dashboard unlocked — everything below is yours.',
    completed: 'All events complete. Deliverables are in progress.',
    delivered: 'Everything delivered. Thank you!',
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
  onPayAdvance,
  payingAdvance,
}: {
  wedding: WeddingDocument;
  onAcceptQuote: () => void;
  acceptingQuote: boolean;
  onRequestChanges: () => void;
  onPayAdvance: () => void;
  payingAdvance: boolean;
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
            Secures your wedding date and unlocks the full dashboard
          </Text>
          <GoldButton
            title="Pay Advance"
            onPress={onPayAdvance}
            loading={payingAdvance}
            icon="lock-open"
          />
          <View style={styles.lockHint}>
            <Ionicons
              name="shield-checkmark"
              size={12}
              color={COLORS.textSecondary}
            />
            <Text style={styles.lockHintText}>
              Secure payment • Powered by Razorpay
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
            Team and event details unlock after advance payment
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
            'Live dashboard tracking',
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

function UnlockedView({
  wedding,
  events,
  installments,
  onPayInstallment,
}: {
  wedding: WeddingDocument;
  events: WeddingEventDocument[];
  installments: InstallmentDocument[];
  onPayInstallment: (inst: InstallmentDocument) => void;
}) {
  const total = wedding.quotation.totalAmount ?? 0;
  const paidAdvance = wedding.advance.paidAmount ?? 0;
  const paidInstallments = installments
    .filter((i) => i.status === 'paid')
    .reduce((acc, i) => acc + i.amount, 0);
  const paid = paidAdvance + paidInstallments;
  const remaining = Math.max(0, total - paid);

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
                  <TouchableOpacity
                    onPress={() => onPayInstallment(inst)}
                    style={styles.payBtn}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.payBtnText}>Pay now</Text>
                  </TouchableOpacity>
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
}: {
  event: WeddingEventDocument;
  customerId: string;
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
      <View style={styles.eventHead}>
        <Ionicons name={iconName} size={18} color={COLORS.accent} />
        <Text style={styles.eventName}>
          {event.customLabel || WEDDING_EVENT_FULL_LABELS[event.eventType]}
        </Text>
        <Text style={styles.eventStatusPill}>
          {WEDDING_EVENT_STATUS_LABELS[event.status]}
        </Text>
      </View>
      <Text style={styles.eventMeta}>
        {date ? formatDate(date) : '—'} • {event.startTime}–{event.endTime}
      </Text>
      <Text style={styles.eventMeta}>{event.location}</Text>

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
              <Text style={[styles.sideTabText, active && styles.sideTabTextActive]}>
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
            showDelivery={event.diskDelivery?.stage === 'delivered_to_customer'}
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
