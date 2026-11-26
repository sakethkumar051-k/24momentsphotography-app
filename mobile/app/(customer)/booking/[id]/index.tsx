import React, { useState, useEffect, useRef } from 'react';
import StudioUpiDetails from '../../../../components/StudioUpiDetails';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { doc, onSnapshot, collection, getDocs, query, where } from 'firebase/firestore';
import { openStudioPdf } from '../../../../lib/studio-pdf';
import { callFn } from '../../../../lib/callFn';
import { Ionicons } from '@expo/vector-icons';
import PhotoGallery from '../../../../components/PhotoGallery';

import { useAuth } from '../../../../hooks/useAuth';
import { db } from '../../../../lib/firebase';
import {
  Card,
  ScreenHeader,
  NextStepHero,
  OutlineButton,
  GoldButton,
  HelpCard,
  StatusBadge,
} from '../../../../components/ui';
import SectionTitle from '../../../../components/ui/SectionTitle';
import DetailRow from '../../../../components/ui/DetailRow';
import BookingTimeline from '../../../../components/BookingTimeline';
import LiveProgressTimeline from '../../../../components/LiveProgressTimeline';
import CrewContactReveal from '../../../../components/CrewContactReveal';
import LifecycleIndicator from '../../../../components/LifecycleIndicator';
import FeedbackForm from '../../../../components/FeedbackForm';
import ChangeRequestCard from '../../../../components/ChangeRequestCard';
import { bookingDashboardUnlocked, bookingHasNoCharge, bookingNextStep } from '../../../../lib/nextStep';
import { requirementsSummary } from '../../../../lib/shoot-catalogue';
import { serviceTypeLabel } from '../../../../lib/serviceTypeLabel';
import {
  COLORS,
  FONTS,
  MAX_FONT_SCALE,
  RADIUS,
  SERVICE_TYPE_LABELS,
  TYPE,
  formatDate,
  formatTime,
  formatPrice,
} from '../../../../constants';
import type { BookingDocument, InstallmentDocument } from '../../../../types';
import { log } from '@/lib/log';

export default function BookingDetailsScreen() {
  const rawId = useLocalSearchParams<{ id?: string | string[] }>().id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const { user } = useAuth();
  const router = useRouter();

  const [booking, setBooking] = useState<BookingDocument | null>(null);
  const [installments, setInstallments] = useState<InstallmentDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [photosError, setPhotosError] = useState(false);
  
  // Photos View State
  const [photos, setPhotos] = useState<{ id: string; url: string }[]>([]);

  // Rating State
  const [existingRating, setExistingRating] = useState<number | null>(null);
  const [hasSubmittedRating, setHasSubmittedRating] = useState(false);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [installmentsError, setInstallmentsError] = useState(false);

  // Scroll anchors so the hero CTA can jump to the relevant section
  const scrollRef = useRef<ScrollView>(null);
  const quotationYRef = useRef(0);
  const ratingYRef = useRef(0);

  useEffect(() => {
    if (!id) { setLoading(false); setLoadError('Booking unavailable.'); return; }
    setLoading(true);
    setLoadError(null);
    setBooking(null);
    let cancelled = false;
    const docRef = doc(db, 'bookings', id);
    const unsubscribe = onSnapshot(
      docRef,
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() } as BookingDocument;
          setBooking(data);
          setLoadError(null);
        } else {
          setBooking(null);
          setLoadError('Booking not found. It may have been removed or your access changed.');
        }
        setLoading(false);
      },
      (err) => {
        if (cancelled) return;
        log.warn('booking listener error', err);
        setBooking(null);
        setLoadError('Could not load your booking. Check your connection and try again.');
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [id, retry]);

  useEffect(() => {
    setExistingRating(null);
    setHasSubmittedRating(false);
    if (!id || !user?.uid) return;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'ratings'), where('bookingId', '==', id), where('customerId', '==', user.uid)),
        );
        if (cancelled) return;
        if (!snap.empty) {
          const data = snap.docs[0].data() as { stars?: number };
          setExistingRating(data.stars ?? null);
          setHasSubmittedRating(true);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, user?.uid, retry]);

  useEffect(() => {
    if (!id) return;
    const q = query(
      collection(db, 'installments'),
      where('bookingId', '==', id),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs.map(
          (d) => ({ id: d.id, ...d.data() } as InstallmentDocument),
        );
        docs.sort(
          (a, b) =>
            (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0),
        );
        setInstallments(docs);
        setInstallmentsError(false);
      },
      (err) => { log.warn('booking installments listener', err); setInstallmentsError(true); },
    );
    return () => unsub();
  }, [id, retry]);

  useEffect(() => {
    setPhotos([]);
    setPhotosError(false);
    if (!id || booking?.deliveryStatus !== 'released') return;
    return onSnapshot(
      query(collection(db, 'deliveries'), where('bookingId', '==', id), where('released', '==', true)),
      snap => {
        const urls = snap.docs.flatMap(record => (record.data().photoUrls ?? []) as string[]);
        setPhotos([...new Set(urls)].map((url, index) => ({ id: String(index), url })));
        setPhotosError(false);
      },
      error => { log.warn('delivery listener failed', error); setPhotosError(true); setPhotos([]); },
    );
  }, [id, booking?.deliveryStatus, retry]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.accent} />
      </View>
    );
  }

  if (!booking || loadError) return (
    <SafeAreaView style={styles.loadingContainer}>
      <View style={styles.errorIcon}>
        <Ionicons name="cloud-offline-outline" size={26} color={COLORS.textPrimary} />
      </View>
      <Text style={styles.errorText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {loadError || 'Booking unavailable.'}
      </Text>
      <GoldButton title="Try again" onPress={() => setRetry(value => value + 1)} style={styles.errorButton} />
      <OutlineButton title="Go back" onPress={() => router.back()} style={styles.errorButtonSpaced} />
    </SafeAreaView>
  );

  const eventDateObj = booking.eventDate?.toDate
    ? booking.eventDate.toDate()
    : new Date();

  const hasRated = hasSubmittedRating || !!booking.rating;
  const displayedRatingScore = existingRating ?? booking.rating?.score ?? 0;

  const quotation = booking.quotation;
  const advance = booking.advance;
  const quotationStatus = quotation?.status;
  const advanceStatus = advance?.status ?? 'not_requested';
  const usesV2Flow = !!quotation;
  const dashboardUnlocked = bookingDashboardUnlocked(booking);

  const nextStep = bookingNextStep(booking, {
    installments,
    hasRated,
    photosCount: photos.length,
  });

  const scrollToY = (y: number) => scrollRef.current?.scrollTo({ y: Math.max(0, y - 90), animated: true });

  const runHeroAction = () => {
    switch (nextStep.action) {
      case 'accept_quote':
        scrollToY(quotationYRef.current);
        break;
      case 'rate':
        scrollToY(ratingYRef.current);
        break;
      default:
        break;
    }
  };

  const heroCtaLabel = (() => {
    switch (nextStep.action) {
      case 'accept_quote':
        return 'Review the price';
      case 'rate':
        return 'Share your feedback';
      default:
        return undefined;
    }
  })();

  const heroBusy = false;
  // Receipts only make sense once the studio has recorded some payment.
  const somethingPaid =
    booking.paymentStatus === 'paid' ||
    booking.advance?.status === 'paid' ||
    installments.some((inst) => inst.status === 'paid');

  const serviceName = booking.customLabel || serviceTypeLabel(booking.serviceType);
  const reference = booking.id.substring(0, 8).toUpperCase();

  // Hero: what is this booking, when, where, and its status.
  const hero = (
    <View style={styles.hero}>
      <View style={styles.heroTop}>
        <View style={styles.heroIcon}>
          <Ionicons name="camera-outline" size={22} color={COLORS.textPrimary} />
        </View>
        <StatusBadge status={booking.status} />
      </View>
      <Text style={styles.heroTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {serviceName}
      </Text>
      <View style={styles.heroMeta}>
        <Ionicons name="calendar-outline" size={16} color={COLORS.textSecondary} />
        <Text style={styles.heroMetaText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {formatDate(eventDateObj)} · {formatTime(eventDateObj)}
        </Text>
      </View>
      <View style={styles.heroMeta}>
        <Ionicons name="location-outline" size={16} color={COLORS.textSecondary} />
        <Text style={styles.heroMetaText} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {booking.eventLocation || 'Location to be confirmed'}
        </Text>
      </View>
      {booking.status !== 'cancelled' && booking.status !== 'declined' && (
        <BookingTimeline status={booking.status} style={styles.heroProgress} />
      )}
    </View>
  );

  // A declined request is closed: explain why, offer rebooking, hide everything else.
  if (booking.status === 'declined') {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader
          title="Your booking"
          onBack={() => router.back()}
        />
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {hero}
          <NextStepHero
            tone="danger"
            eyebrow="Request declined"
            title="The studio can't take this booking"
            body={booking.declineReason
              ? `Reason: ${booking.declineReason}`
              : 'Unfortunately the studio can’t take this booking on this date. Try another date or service.'}
            style={styles.heroCard}
          />

          <Section title="Book something else" subtitle="Pick another date or service. We'd love to capture your moments.">
            <OutlineButton
              title="Explore services"
              onPress={() => router.push('/(customer)/book')}
            />
          </Section>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title="Your booking"
        onBack={() => router.back()}
        rightAction={
          <TouchableOpacity
            onPress={() =>
              router.push(`/(customer)/booking/${booking.id}/chat` as never)
            }
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={styles.chatButton}
            accessibilityRole="button"
            accessibilityLabel="Open studio chat"
          >
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={20}
              color={COLORS.textPrimary}
            />
          </TouchableOpacity>
        }
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        {hero}

        {nextStep.tone === 'gold' || nextStep.action === 'accept_quote' || nextStep.action === 'rate' ? (
          <NextStepHero
            eyebrow={nextStep.eyebrow}
            title={nextStep.title}
            body={nextStep.body}
            amount={nextStep.action === 'pay_studio_cash' && nextStep.amountPaise != null ? formatPrice(nextStep.amountPaise) : undefined}
            tone={nextStep.tone}
            ctaLabel={heroCtaLabel}
            onCtaPress={runHeroAction}
            ctaLoading={heroBusy}
            style={styles.heroCard}
          />
        ) : (
          <View style={styles.quietNext}>
            <Text style={styles.quietNextEyebrow} maxFontSizeMultiplier={MAX_FONT_SCALE}>What's happening</Text>
            <Text style={styles.quietNextTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{nextStep.title}</Text>
            {!!nextStep.body && (
              <Text style={styles.quietNextBody}>{nextStep.body}</Text>
            )}
          </View>
        )}

        {nextStep.action === 'pay_studio_cash' && !dashboardUnlocked && (
          <View style={styles.upiWrap}><StudioUpiDetails /></View>
        )}

        <Section title="Details">
          <Card style={styles.sectionCard}>
            <DetailRow label="Service" value={serviceName} divider={false} />
            <DetailRow
              label="Coverage"
              value={`${requirementsSummary(booking.serviceRequirements)}${booking.coverageSide ? ` · ${booking.coverageSide} side` : ''}`}
            />
            {booking.cameraCount ? (
              <DetailRow
                label="Cameras"
                value={`${booking.cameraCount} ${booking.cameraCount === 1 ? 'camera' : 'cameras'}`}
              />
            ) : null}
            <DetailRow label="Date" value={formatDate(eventDateObj)} />
            <DetailRow label="Time" value={formatTime(eventDateObj)} />
            <DetailRow label="Location" value={booking.eventLocation || 'To be confirmed'} />
            {dashboardUnlocked && booking.assignedPhotographerName ? (
              <DetailRow label="Photographer" value={booking.assignedPhotographerName} />
            ) : null}
          </Card>
        </Section>

        {(quotationStatus === 'sent' || quotationStatus === 'accepted') && quotation && (
          <View
            onLayout={(e) => {
              quotationYRef.current = e.nativeEvent.layout.y;
            }}
          >
            <QuotationBreakdown booking={booking} />
          </View>
        )}

        {dashboardUnlocked && booking.progress && (
          <Section title="Live progress">
            <Card style={styles.sectionCard}>
              <LiveProgressTimeline progress={booking.progress} />
            </Card>
          </Section>
        )}

        {dashboardUnlocked && booking.assignedPhotographerId && (
          <Section title="Your crew">
            <Card style={styles.sectionCard}>
              <CrewContactReveal
                target={{ kind: 'booking', bookingId: booking.id }}
              />
            </Card>
          </Section>
        )}

        {dashboardUnlocked && (booking.album || booking.diskDelivery) && (
          <Section title="After the shoot">
            <Card style={styles.sectionCard}>
              {booking.diskDelivery && (
                <LifecycleIndicator
                  track="diskDelivery"
                  lifecycle={booking.diskDelivery}
                />
              )}
              {booking.album && booking.diskDelivery && (
                <View style={styles.lifecycleSpacer} />
              )}
              {booking.album && (
                <LifecycleIndicator track="album" lifecycle={booking.album} />
              )}
            </Card>
          </Section>
        )}

        {dashboardUnlocked && installmentsError && (
          <Section title="Payments">
            <Card style={styles.sectionCard}>
              <Text style={styles.inlineError} maxFontSizeMultiplier={MAX_FONT_SCALE}>Could not load payment details.</Text>
              <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} />
            </Card>
          </Section>
        )}
        {dashboardUnlocked && !installmentsError && (
          <PaymentsSummary
            booking={booking}
            installments={installments}
          />
        )}

        {dashboardUnlocked && booking.deliveryStatus === 'released' && (
          <Section title="Your photos" subtitle={`${photos.length} photos delivered`}>
            <Card style={styles.sectionCard}>
              <PhotoGallery urls={photos.map(photo => photo.url)} />
              {photosError && (
                <View>
                  <Text style={styles.inlineError} maxFontSizeMultiplier={MAX_FONT_SCALE}>Could not load your photos.</Text>
                  <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} />
                </View>
              )}
              {photos.length === 0 && !photosError && (
                <Text style={styles.mutedText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Preparing your digital album…</Text>
              )}
            </Card>
          </Section>
        )}

        {dashboardUnlocked && booking.deliveryStatus === 'released' && !hasRated && (
          <View
            onLayout={(e) => {
              ratingYRef.current = e.nativeEvent.layout.y;
            }}
          >
            <Section
              title="Rate your experience"
              subtitle={`How was your session with ${booking.assignedPhotographerName || 'our team'}?`}
            >
              <Card style={styles.sectionCard}>
                <FeedbackForm
                  target={{
                    kind: 'booking',
                    bookingId: booking.id,
                    photographerId: booking.assignedPhotographerId,
                  }}
                  customerId={booking.customerId}
                  showAlbum={booking.album?.stage === 'delivered'}
                  showDelivery={
                    booking.diskDelivery?.stage === 'delivered_to_customer'
                  }
                  onSubmitted={() => setHasSubmittedRating(true)}
                />
              </Card>
            </Section>
          </View>
        )}

        {dashboardUnlocked && hasRated && (
          <Section title="Your rating">
            <Card style={styles.ratedCard}>
              <Text style={styles.ratedStars} accessibilityLabel={`You rated this session ${Math.max(1, Math.min(5, Math.round(displayedRatingScore)))} out of 5`}>
                {Array(Math.max(1, Math.min(5, Math.round(displayedRatingScore)))).fill('★').join('')}
              </Text>
              <Text style={styles.ratedText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Thanks for rating this session.</Text>
            </Card>
          </Section>
        )}

        {(booking.status === 'delivered' || booking.status === 'completed') && (
          <Section title="Book again" subtitle="Loved your experience? Book another session.">
            <OutlineButton
              title="Book the same service"
              icon="refresh-outline"
              onPress={() => router.push({ pathname: '/(customer)/book', params: { serviceType: booking.serviceType } })}
            />
          </Section>
        )}

        <View style={styles.changeWrap}>
          <ChangeRequestCard
            parentType="booking"
            parentId={booking.id}
            visible={
              !(['delivered', 'declined', 'cancelled'] as string[]).includes(
                booking.status,
              )
            }
          />
        </View>

        <Section title="Help and documents">
          <Card style={styles.listCard}>
            <ListRow
              icon="chatbubbles-outline"
              title="Message the studio"
              subtitle="Questions about your session? We're one message away."
              onPress={() =>
                router.push(`/(customer)/booking/${booking.id}/chat` as never)
              }
            />
            {somethingPaid && (
              <ListRow
                icon="download-outline"
                title="Download receipts"
                subtitle="PDF of payments for this session"
                loading={receiptLoading}
                divider
                onPress={async () => {
                  if (receiptLoading) return;
                  setReceiptLoading(true);
                  try {
                    await openStudioPdf('receipt', {
                      parentType: 'booking',
                      parentId: booking.id,
                    });
                  } finally {
                    setReceiptLoading(false);
                  }
                }}
              />
            )}
          </Card>
        </Section>

        <HelpCard
          context={`quotation help for my ${serviceTypeLabel(booking.serviceType)} booking #${reference}`}
          style={styles.helpBlock}
        />

        <Text style={styles.footerMeta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Booking #{reference}
          {booking.createdAt?.toDate
            ? ` · Booked ${formatDate(booking.createdAt.toDate())}`
            : ''}
        </Text>
      </ScrollView>

    </SafeAreaView>
  );
}

/** A titled group: sentence-case heading, then its card(s). */
function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <SectionTitle title={title} subtitle={subtitle} />
      {children}
    </View>
  );
}

/** Settings-style row: icon tile, title, subtitle, chevron. */
function ListRow({
  icon,
  title,
  subtitle,
  onPress,
  loading,
  divider,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  onPress: () => void;
  loading?: boolean;
  divider?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ busy: !!loading }}
      style={[styles.listRow, divider && styles.listRowDivider]}
    >
      <View style={styles.listIcon}>
        <Ionicons name={icon} size={20} color={COLORS.textPrimary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.listTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{title}</Text>
        {!!subtitle && (
          <Text style={styles.listSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>{subtitle}</Text>
        )}
      </View>
      {loading ? (
        <ActivityIndicator color={COLORS.textSecondary} />
      ) : (
        <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
      )}
    </TouchableOpacity>
  );
}

function QuotationBreakdown({ booking }: { booking: BookingDocument }) {
  const quotation = booking.quotation;
  const status = quotation?.status ?? 'draft';
  const [declining, setDeclining] = useState(false);
  const [accepting, setAccepting] = useState(false);

  const doAccept = async () => {
    setAccepting(true);
    try {
      await callFn('acceptBookingQuotation', { bookingId: booking.id, expectedVersion: quotation.version ?? 0 });
      Alert.alert(
        'Price accepted',
        'Thank you. We will now ask you for the booking amount to hold your date.',
      );
    } catch (err) {
      const e = err as { message?: string };
      Alert.alert(
        'Could not accept',
        e?.message || 'Please check your internet and try again.',
      );
    } finally {
      setAccepting(false);
    }
  };

  const confirmAccept = () => {
    if (status !== 'sent' || accepting) return;
    Alert.alert(
      'Accept this price?',
      `Total ${formatPrice(quotation.totalAmount ?? 0)}. You are not paying anything right now — we will ask for the booking amount next.`,
      [
        { text: 'Not yet', style: 'cancel' },
        { text: 'Yes, accept', onPress: () => void doAccept() },
      ],
    );
  };

  const doDecline = async () => {
    setDeclining(true);
    try {
      await callFn('declineBookingQuotation', { bookingId: booking.id, expectedVersion: quotation.version ?? 0 });
      Alert.alert(
        'Quotation declined',
        "The studio has been notified and can send you a revised price.",
      );
    } catch (err) {
      const e = err as { message?: string };
      Alert.alert('Error', e?.message || 'Could not decline the quotation. Please try again.');
    } finally {
      setDeclining(false);
    }
  };

  const confirmDecline = () => {
    if (status !== 'sent' || declining) return;
    Alert.alert(
      'Decline this quotation?',
      'If the price or items don’t work for you, decline it and our studio will send a revised quote.',
      [
        { text: 'Keep reviewing', style: 'cancel' },
        { text: 'Decline', style: 'destructive', onPress: () => void doDecline() },
      ],
    );
  };

  return (
    <View style={styles.section}>
      <SectionTitle
        title="Your price"
        subtitle={quotation.sentAt?.toDate ? `Sent on ${formatDate(quotation.sentAt.toDate())}` : undefined}
      />
      <Card style={styles.sectionCard}>
        {(quotation.lineItems ?? []).map((li, i) => (
          <DetailRow key={i} label={li.label} value={formatPrice(li.amount)} divider={i > 0} />
        ))}

        <DetailRow
          label="Total"
          value={formatPrice(quotation.totalAmount ?? 0)}
          strong
          divider={(quotation.lineItems ?? []).length > 0}
        />

        {!!quotation.notes && (
          <Text style={styles.quotationNotes} maxFontSizeMultiplier={MAX_FONT_SCALE}>{quotation.notes}</Text>
        )}

        {status === 'accepted' && (
          <View style={styles.acceptedRow}>
            <Ionicons name="checkmark-circle" size={18} color={COLORS.success} />
            <Text style={styles.acceptedText} maxFontSizeMultiplier={MAX_FONT_SCALE}>You accepted this price</Text>
          </View>
        )}

        {status === 'sent' && (
          <>
            <Text style={styles.quotationHelp} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Accepting does not charge you anything. We will ask for the booking
              amount after this.
            </Text>
            <GoldButton
              title="Accept this price"
              onPress={confirmAccept}
              loading={accepting}
              disabled={declining}
              style={{ marginTop: 16 }}
            />
            <TouchableOpacity
              onPress={confirmDecline}
              disabled={declining || accepting}
              style={styles.declineQuoteBtn}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Price is too high, ask for a new one"
            >
              <Text style={styles.declineQuoteText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {declining ? 'Sending…' : 'Price is too high — ask for a new one'}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </Card>
    </View>
  );
}

function PaymentsSummary({
  booking,
  installments,
}: {
  booking: BookingDocument;
  installments: InstallmentDocument[];
}) {
  const usesV2 = !!booking.quotation;
  const fullyPaid = booking.paymentStatus === 'paid';
  const noCharge = bookingHasNoCharge(booking);
  const total = booking.quotation?.totalAmount ?? booking.price ?? null;
  const advance = booking.advance;
  const advancePaid = (usesV2 && advance?.status === 'paid') || fullyPaid;
  const paidInstallmentsSum = installments.reduce(
    (sum, i) => sum + (i.status === 'paid' ? i.amount ?? 0 : 0),
    0,
  );
  const remaining =
    fullyPaid
      ? 0
      : total != null
        ? Math.max(
            0,
            total -
              (advancePaid ? advance?.paidAmount ?? advance?.amount ?? 0 : 0) -
              paidInstallmentsSum,
          )
        : null;
  // UPI details and pay instructions only while something is actually owed.
  const paymentDue =
    !noCharge &&
    !fullyPaid &&
    ((usesV2 && advance?.status === 'requested') ||
      (!usesV2 && booking.paymentStatus === 'requested') ||
      installments.some((inst) => inst.status === 'requested') ||
      (remaining != null && remaining > 0));

  const advanceLabel = `Advance${advance?.percentage != null ? ` (${advance.percentage}%)` : ''}`;

  return (
    <View style={styles.section}>
      <SectionTitle title="Payments" />
      <Card style={styles.sectionCard}>
        {noCharge ? (
          <View style={styles.paidBanner}>
            <Ionicons name="checkmark-circle" size={18} color={COLORS.success} />
            <Text style={styles.paidBannerText} maxFontSizeMultiplier={MAX_FONT_SCALE}>No payment due</Text>
          </View>
        ) : fullyPaid ? (
          <View style={styles.paidBanner}>
            <Ionicons name="checkmark-circle" size={18} color={COLORS.success} />
            <Text style={styles.paidBannerText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Paid in full — received by the studio</Text>
          </View>
        ) : null}

        {total != null && (
          <DetailRow label="Total" value={formatPrice(total)} strong divider={false} />
        )}

        {advancePaid && advance && (
          <DetailRow
            label={`${advanceLabel} · paid`}
            value={formatPrice(advance.paidAmount ?? advance.amount ?? 0)}
            valueColor={COLORS.success}
          />
        )}

        {!noCharge && !advancePaid && usesV2 && advance && (
          <DetailRow
            label={advanceLabel}
            value={advance.status === 'requested'
              ? `${formatPrice(advance.amount ?? 0)} — due now`
              : 'Not requested yet'}
            valueColor={advance.status === 'requested' ? COLORS.accent : COLORS.textSecondary}
          />
        )}

        {!usesV2 && booking.paymentStatus === 'unpaid' && (
          <Text style={styles.paymentInfoText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            The studio will tell you the amount. We&apos;ll mark it here once received.
          </Text>
        )}

        {!usesV2 && booking.paymentStatus === 'requested' && (
          <DetailRow label="Amount due" value={formatPrice(booking.price || 0)} strong valueColor={COLORS.accent} />
        )}

        {!usesV2 && booking.paymentStatus === 'paid' && (
          <DetailRow label="Amount paid" value={formatPrice(booking.price || 0)} valueColor={COLORS.success} />
        )}

        {!noCharge && installments.map((inst) => (
          <DetailRow
            key={inst.id}
            label={`Installment ${inst.installmentNumber}${inst.dueDate?.toDate ? ` · due ${formatDate(inst.dueDate.toDate())}` : ''}`}
            value={
              <View style={styles.installmentValue}>
                <Text style={styles.installmentAmount} maxFontSizeMultiplier={MAX_FONT_SCALE}>{formatPrice(inst.amount)}</Text>
                <View
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor:
                        inst.status === 'paid'
                          ? 'rgba(62,157,124,0.16)'
                          : inst.status === 'requested'
                            ? COLORS.accentBg
                            : COLORS.bgElevated,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.miniChipText,
                      {
                        color:
                          inst.status === 'paid'
                            ? COLORS.success
                            : inst.status === 'requested'
                              ? COLORS.accent
                              : COLORS.textSecondary,
                      },
                    ]}
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                  >
                    {inst.status === 'paid' ? 'Paid' : inst.status === 'requested' ? 'Due now' : 'Pending'}
                  </Text>
                </View>
              </View>
            }
          />
        ))}

        {remaining != null && remaining > 0 && (
          <DetailRow label="Remaining" value={formatPrice(remaining)} strong />
        )}

        {paymentDue && (
          <>
            <View style={styles.upiInCard}><StudioUpiDetails /></View>
            <View style={styles.cashInfo}>
              <Ionicons name="wallet-outline" size={16} color={COLORS.textSecondary} />
              <Text style={styles.cashInfoText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                Pay the studio directly by UPI or cash — we&apos;ll mark it here once received.
              </Text>
            </View>
          </>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    paddingHorizontal: 24,
  },
  errorIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  errorText: {
    color: COLORS.textPrimary,
    textAlign: 'center',
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 22,
    marginBottom: 20,
    maxWidth: 320,
  },
  errorButton: {
    alignSelf: 'stretch',
  },
  errorButtonSpaced: {
    alignSelf: 'stretch',
    marginTop: 12,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 60,
  },
  chatButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Hero
  hero: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 20,
    marginBottom: 12,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontFamily: FONTS.heading,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.5,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  heroMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  heroMetaText: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  heroProgress: {
    marginTop: 18,
  },
  heroCard: {
    marginBottom: 0,
  },

  quietNext: {
    padding: 20,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  quietNextEyebrow: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13.5,
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  quietNextTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.section,
    lineHeight: 24,
    color: COLORS.textPrimary,
  },
  quietNextBody: {
    marginTop: 6,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  upiWrap: {
    marginTop: 12,
  },

  section: {
    marginTop: 28,
  },
  sectionCard: {
    paddingVertical: 6,
    paddingHorizontal: 18,
  },
  listCard: {
    paddingVertical: 4,
    paddingHorizontal: 16,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 64,
    paddingVertical: 12,
  },
  listRowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  listIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listTitle: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  listSubtitle: {
    marginTop: 2,
    fontFamily: FONTS.body,
    fontSize: 14,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  changeWrap: {
    marginTop: 28,
  },
  footerMeta: {
    marginTop: 24,
    textAlign: 'center',
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textTertiary,
  },
  inlineError: {
    color: COLORS.error,
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.body,
    lineHeight: 22,
    paddingVertical: 12,
  },
  mutedText: {
    color: COLORS.textSecondary,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    paddingVertical: 12,
  },
  paymentInfoText: {
    fontSize: TYPE.bodySm,
    lineHeight: 20,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    paddingVertical: 12,
  },
  paidBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(62,157,124,0.12)',
  },
  paidBannerText: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.success,
  },
  installmentValue: {
    alignItems: 'flex-end',
    gap: 6,
  },
  installmentAmount: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  miniChip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  miniChipText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12.5,
  },
  upiInCard: {
    marginTop: 8,
  },
  cashInfo: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 14,
  },
  cashInfoText: {
    flex: 1,
    fontSize: TYPE.bodySm,
    lineHeight: 20,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  quotationNotes: {
    marginTop: 4,
    marginBottom: 8,
    padding: 14,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 12,
    fontSize: TYPE.bodySm,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  acceptedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  acceptedText: {
    fontSize: 15,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.success,
  },
  quotationHelp: {
    marginTop: 8,
    fontSize: TYPE.bodySm,
    lineHeight: 20,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  declineQuoteBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    marginTop: 4,
    marginBottom: 8,
  },
  declineQuoteText: {
    fontSize: 15,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
  },
  lifecycleSpacer: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
    marginVertical: 14,
  },
  ratedCard: {
    paddingVertical: 20,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  ratedStars: {
    fontSize: 24,
    letterSpacing: 4,
    color: COLORS.accent,
  },
  ratedText: {
    marginTop: 6,
    fontSize: TYPE.body,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  helpBlock: {
    marginTop: 28,
  },
});
