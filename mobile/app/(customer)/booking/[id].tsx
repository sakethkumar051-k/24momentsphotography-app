import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  Linking,
  TouchableOpacity,
  Modal,
  FlatList,
  Image,
  Dimensions,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { doc, onSnapshot, collection, getDocs, query, where } from 'firebase/firestore';
import { callFn } from '../../../lib/callFn';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';

import { db } from '../../../lib/firebase';
import { isExpoGo } from '../../../lib/expoRuntime';
import {
  isTestOrderId,
  confirmTestOrder,
  isPayUOrderId,
  payuCheckoutUrl,
  openExternalUrl,
} from '../../../lib/testGateway';
import { Card, ScreenHeader, NextStepHero, OutlineButton } from '../../../components/ui';
import BookingTimeline from '../../../components/BookingTimeline';
import LiveProgressTimeline from '../../../components/LiveProgressTimeline';
import CrewContactReveal from '../../../components/CrewContactReveal';
import LifecycleIndicator from '../../../components/LifecycleIndicator';
import FeedbackForm from '../../../components/FeedbackForm';
import { bookingNextStep } from '../../../lib/nextStep';
import {
  COLORS,
  FONTS,
  SERVICE_TYPE_LABELS,
  formatDate,
  formatTime,
  formatPrice,
} from '../../../constants';
import type { BookingDocument, InstallmentDocument } from '../../../types';
import { log } from '@/lib/log';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function BookingDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [booking, setBooking] = useState<BookingDocument | null>(null);
  const [installments, setInstallments] = useState<InstallmentDocument[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Payment
  const [processingPayment, setProcessingPayment] = useState(false);
  
  // Photos View State
  const [photos, setPhotos] = useState<{ id: string; url: string }[]>([]);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);
  const [downloadingPhotos, setDownloadingPhotos] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState('');

  // Rating State
  const [existingRating, setExistingRating] = useState<number | null>(null);
  const [hasSubmittedRating, setHasSubmittedRating] = useState(false);
  const [payingAdvance, setPayingAdvance] = useState(false);

  // Scroll anchors so the hero CTA can jump to the relevant section
  const scrollRef = useRef<ScrollView>(null);
  const quotationYRef = useRef(0);
  const ratingYRef = useRef(0);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const docRef = doc(db, 'bookings', id);
    const unsubscribe = onSnapshot(
      docRef,
      (snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() } as BookingDocument;
          setBooking(data);
          if (data.deliveryStatus === 'released') {
            fetchPhotos(data.id);
          }
        } else {
          Alert.alert('Error', 'Booking not found');
          router.back();
        }
        setLoading(false);
      },
      (err) => {
        if (cancelled) return;
        log.warn('booking listener error', err);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'ratings'), where('bookingId', '==', id)),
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
  }, [id]);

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
      },
      (err) => log.warn('booking installments listener', err),
    );
    return () => unsub();
  }, [id]);

  const fetchPhotos = async (bookingId: string) => {
    try {
      const snap = await getDocs(
        query(collection(db, 'deliveries'), where('bookingId', '==', bookingId)),
      );
      if (snap.empty) {
        setPhotos([]);
        return;
      }
      const delivery = snap.docs[0].data() as {
        photoUrls?: string[];
        thumbnailUrls?: string[];
        released?: boolean;
      };
      if (!delivery.released) {
        setPhotos([]);
        return;
      }
      const urls = delivery.photoUrls ?? [];
      setPhotos(urls.map((url, idx) => ({ id: `${idx}`, url })));
    } catch (err) {
      log.warn('fetchPhotos failed', err);
    }
  };

  const handlePayInstallment = async (inst: InstallmentDocument) => {
    if (!inst.razorpayOrderId || !inst.amount) {
      Alert.alert('Not ready', 'Installment is not ready yet.');
      return;
    }
    if (isTestOrderId(inst.razorpayOrderId)) {
      try {
        await confirmTestOrder(inst.razorpayOrderId);
        Alert.alert(
          'Test payment recorded',
          'No real Razorpay creds are configured. Status updated.',
        );
      } catch (err) {
        const e = err as { message?: string };
        Alert.alert('Test pay failed', e?.message || 'Could not confirm');
      }
      return;
    }
    if (isPayUOrderId(inst.razorpayOrderId)) {
      try {
        await openExternalUrl(payuCheckoutUrl(inst.razorpayOrderId));
      } catch (err) {
        const e = err as { message?: string };
        Alert.alert('Could not open PayU', e?.message || 'Try again.');
      }
      return;
    }
    const razorpayKey = process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID;
    const webUrlBase = process.env.EXPO_PUBLIC_PAYMENT_WEB_URL;
    const useWeb = Platform.OS === 'ios' || isExpoGo() || !razorpayKey;
    if (useWeb) {
      if (!webUrlBase) {
        Alert.alert(
          'Payment link unavailable',
          'Hosted checkout URL is not configured.',
        );
        return;
      }
      await Linking.openURL(
        `${webUrlBase}/${id}/installment/${inst.id}`,
      );
      return;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const RazorpayCheckout = require('react-native-razorpay').default;
      await RazorpayCheckout.open({
        key: razorpayKey,
        amount: inst.amount,
        currency: 'INR',
        order_id: inst.razorpayOrderId,
        name: '24 Moments Photography',
        description: `Installment ${inst.installmentNumber}`,
        prefill: {
          name: booking?.customerName,
          contact: booking?.customerPhone,
        },
        theme: { color: COLORS.accent },
      });
      Alert.alert(
        'Payment submitted',
        'Your installment is being confirmed and should update shortly.',
      );
    } catch (err) {
      const e = err as { description?: string; code?: number | string };
      if (e?.code !== 2 /* user cancelled */) {
        Alert.alert(
          'Payment not completed',
          e?.description || 'The payment was not completed.',
        );
      }
    }
  };

  const handlePayment = async () => {
    if (!booking || !booking.price || booking.price <= 0) {
      Alert.alert('Not ready', 'Price has not been set yet for this booking.');
      return;
    }
    if (!booking.paymentOrderId) {
      Alert.alert(
        'Not ready',
        'Payment has not been initiated by the studio yet. Please try again shortly.',
      );
      return;
    }

    if (isTestOrderId(booking.paymentOrderId)) {
      setProcessingPayment(true);
      try {
        await confirmTestOrder(booking.paymentOrderId);
        Alert.alert(
          'Test payment recorded',
          'No real Razorpay creds are configured. Status updated.',
        );
      } catch (err) {
        const e = err as { message?: string };
        Alert.alert('Test pay failed', e?.message || 'Could not confirm');
      } finally {
        setProcessingPayment(false);
      }
      return;
    }

    if (isPayUOrderId(booking.paymentOrderId)) {
      try {
        await openExternalUrl(payuCheckoutUrl(booking.paymentOrderId));
      } catch (err) {
        const e = err as { message?: string };
        Alert.alert('Could not open PayU', e?.message || 'Try again.');
      }
      return;
    }

    const razorpayKey = process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID;
    const webUrlBase = process.env.EXPO_PUBLIC_PAYMENT_WEB_URL;

    setProcessingPayment(true);
    try {
      // Always prefer the web checkout flow if it's configured — it does a
      // signed verification on the server after payment.
      const useWeb = Platform.OS === 'ios' || isExpoGo() || !razorpayKey;
      if (useWeb) {
        if (!webUrlBase) {
          Alert.alert(
            'Payment link unavailable',
            'Please contact the studio — the hosted checkout URL is not configured.',
          );
          return;
        }
        await Linking.openURL(`${webUrlBase}/${booking.id}`);
        return;
      }

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const RazorpayCheckout = require('react-native-razorpay').default;
      const options = {
        description: `Booking #${booking.id.substring(0, 8)}`,
        currency: 'INR',
        key: razorpayKey,
        amount: booking.price,
        name: '24 Moments Photography',
        order_id: booking.paymentOrderId,
        prefill: {
          contact: booking.customerPhone,
          name: booking.customerName,
        },
        theme: { color: COLORS.accent },
      };

      try {
        // Razorpay returns payment_id / order_id / signature; the backend
        // webhook (and the admin /api/payments/verify route) are the only
        // authorities that mark the booking as paid after signature
        // verification, so we do NOT write paymentStatus from the client.
        await RazorpayCheckout.open(options);
        Alert.alert(
          'Payment submitted',
          'Your payment is being confirmed and should update shortly.',
        );
      } catch (err) {
        const error = err as { description?: string; code?: string | number };
        if (error?.code !== 2 /* user cancelled */) {
          Alert.alert(
            'Payment not completed',
            error?.description || 'The payment was not completed.',
          );
        }
      }
    } catch {
      Alert.alert('Error', 'Could not open payment gateway');
    } finally {
      setProcessingPayment(false);
    }
  };
  // formatPrice imported from constants
  
  const requestMediaPermissions = async () => {
    const { status } = await MediaLibrary.requestPermissionsAsync();
    return status === 'granted';
  };

  const handleDownloadAll = async () => {
    if (photos.length === 0) return;
    const hasPermission = await requestMediaPermissions();
    if (!hasPermission) {
      Alert.alert('Permission Denied', 'Need media library access to save photos.');
      return;
    }

    setDownloadingPhotos(true);
    let successCount = 0;
    
    // Fallback if cacheDirectory is missing
    const saveDir = FileSystem.documentDirectory || FileSystem.cacheDirectory || 'file:///tmp/';

    for (let i = 0; i < photos.length; i++) {
      try {
        setDownloadProgress(`Saving ${i + 1} of ${photos.length}...`);
        const fileUri = `${saveDir}photo_${booking?.id}_${i}.jpg`;
        const { uri } = await FileSystem.downloadAsync(photos[i].url, fileUri);
        await MediaLibrary.saveToLibraryAsync(uri);
        successCount++;
      } catch (err) {
        log.warn('Failed to download photo', err);
      }
    }
    
    setDownloadingPhotos(false);
    setDownloadProgress('');
    Alert.alert('Download Complete', `Successfully saved ${successCount} photos to gallery.`);
  };

  const handleDownloadSingle = async (url: string) => {
    const hasPermission = await requestMediaPermissions();
    if (!hasPermission) return;
    try {
      const saveDir = FileSystem.documentDirectory || FileSystem.cacheDirectory || 'file:///tmp/';
      const fileUri = `${saveDir}photo_${Date.now()}.jpg`;
      const { uri } = await FileSystem.downloadAsync(url, fileUri);
      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert('Saved', 'Photo successfully saved to gallery.');
    } catch {
      Alert.alert('Error', 'Failed to save photo.');
    }
  };

  const handlePayAdvance = async () => {
    if (!booking) return;
    const advance = booking.advance;
    if (booking.advance?.status !== 'requested' || !advance?.amount || !advance.razorpayOrderId) {
      Alert.alert('Not ready', 'Your advance request is not ready yet. Please try again shortly.');
      return;
    }
    if (isTestOrderId(advance.razorpayOrderId)) {
      setPayingAdvance(true);
      try {
        await confirmTestOrder(advance.razorpayOrderId);
        Alert.alert(
          'Test payment recorded',
          'No real Razorpay creds are configured. Dashboard unlocking.',
        );
      } catch (err) {
        const e = err as { message?: string };
        Alert.alert('Test pay failed', e?.message || 'Could not confirm');
      } finally {
        setPayingAdvance(false);
      }
      return;
    }
    if (isPayUOrderId(advance.razorpayOrderId)) {
      try {
        await openExternalUrl(payuCheckoutUrl(advance.razorpayOrderId));
      } catch (err) {
        const e = err as { message?: string };
        Alert.alert('Could not open PayU', e?.message || 'Try again.');
      }
      return;
    }
    const razorpayKey = process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID;
    const webUrlBase = process.env.EXPO_PUBLIC_PAYMENT_WEB_URL;
    setPayingAdvance(true);
    try {
      const useWeb = Platform.OS === 'ios' || isExpoGo() || !razorpayKey;
      if (useWeb) {
        if (!webUrlBase) {
          Alert.alert(
            'Payment link unavailable',
            'Please contact the studio — the hosted checkout URL is not configured.',
          );
          return;
        }
        await Linking.openURL(`${webUrlBase}/${booking.id}/advance`);
        return;
      }
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const RazorpayCheckout = require('react-native-razorpay').default;
      const options = {
        description: `Advance for booking #${booking.id.substring(0, 8)}`,
        currency: 'INR',
        key: razorpayKey,
        amount: advance.amount,
        name: '24 Moments Photography',
        order_id: advance.razorpayOrderId,
        prefill: {
          contact: booking.customerPhone,
          name: booking.customerName,
        },
        theme: { color: COLORS.accent },
      };
      try {
        await RazorpayCheckout.open(options);
        Alert.alert(
          'Payment submitted',
          'Your advance is being confirmed and your dashboard will unlock shortly.',
        );
      } catch (err) {
        const error = err as { description?: string; code?: number | string };
        if (error?.code !== 2 /* user cancelled */) {
          Alert.alert(
            'Payment not completed',
            error?.description || 'The payment was not completed.',
          );
        }
      }
    } finally {
      setPayingAdvance(false);
    }
  };

  if (loading || !booking) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.accent} />
      </View>
    );
  }

  const eventDateObj = booking.eventDate?.toDate
    ? booking.eventDate.toDate()
    : new Date();

  const hasRated = hasSubmittedRating || !!booking.rating;
  const displayedRatingScore = existingRating ?? booking.rating?.score ?? 0;

  const quotation = booking.quotation;
  const advance = booking.advance;
  const quotationStatus = quotation?.status;
  const advanceStatus = advance?.status ?? 'not_requested';
  // V2 flow runs whenever quotation has been initialized. Legacy bookings
  // (created before the V2 schema) have no quotation field — fall through to
  // the old payment-only flow.
  const usesV2Flow = !!quotation;
  const dashboardUnlocked = !usesV2Flow || advanceStatus === 'paid';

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
      case 'pay_advance':
        void handlePayAdvance();
        break;
      case 'pay_balance':
        void handlePayment();
        break;
      case 'pay_installment': {
        const inst = installments.find((i) => i.id === nextStep.installmentId);
        if (inst) void handlePayInstallment(inst);
        break;
      }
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
        return 'Review & Accept Quotation';
      case 'pay_advance':
        return `Pay Advance ${formatPrice(nextStep.amountPaise ?? 0)}`;
      case 'pay_balance':
        return `Pay Now ${formatPrice(nextStep.amountPaise ?? 0)}`;
      case 'pay_installment':
        return `Pay Installment ${formatPrice(nextStep.amountPaise ?? 0)}`;
      case 'rate':
        return 'Share Your Feedback';
      default:
        return undefined;
    }
  })();

  const heroBusy =
    (nextStep.action === 'pay_advance' && payingAdvance) ||
    (nextStep.action === 'pay_balance' && processingPayment);

  // A declined request is closed: explain why, offer rebooking, hide everything else.
  if (booking.status === 'declined') {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader
          title={`${SERVICE_TYPE_LABELS[booking.serviceType]} Session`}
          onBack={() => router.back()}
        />
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={[styles.sectionCard, { borderColor: 'rgba(201,90,79,0.35)' }]}>
            <View style={styles.lockedRow}>
              <Ionicons name="close-circle" size={20} color="#C95A4F" />
              <Text style={[styles.lockedTitle, { color: '#C95A4F' }]}>
                Request declined
              </Text>
            </View>
            <Text style={styles.lockedSubtitle}>
              {booking.declineReason
                ? `The studio can't take this booking: ${booking.declineReason}`
                : "Unfortunately the studio can't take this booking on this date. Try another date or service."}
            </Text>
          </View>

          <View style={styles.rebookSection}>
            <Text style={styles.rebookTitle}>BOOK SOMETHING ELSE</Text>
            <Text style={styles.rebookSubtitle}>
              Pick another date or service — we&apos;d love to capture your moments
            </Text>
            <OutlineButton
              title="Explore Services"
              onPress={() => router.push('/(customer)/book')}
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title={`${SERVICE_TYPE_LABELS[booking.serviceType]} Session`}
        onBack={() => router.back()}
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.timelineWrapper}>
          <BookingTimeline status={booking.status} />
        </View>

        <NextStepHero
          eyebrow={nextStep.eyebrow}
          title={nextStep.title}
          body={nextStep.body}
          tone={nextStep.tone}
          ctaLabel={heroCtaLabel}
          onCtaPress={runHeroAction}
          ctaLoading={heroBusy}
          style={styles.heroCard}
        />

        <Card style={styles.sectionCard}>
          <Text style={styles.sectionLabel}>EVENT DETAILS</Text>
          <View style={styles.detailRow}>
            <Ionicons name="camera" size={16} color={COLORS.accent} />
            <Text style={styles.detailTitle}>Service</Text>
            <Text style={styles.detailValue}>{SERVICE_TYPE_LABELS[booking.serviceType]}</Text>
          </View>
          {booking.cameraCount ? (
            <View style={styles.detailRow}>
              <Ionicons name="videocam" size={16} color={COLORS.accent} />
              <Text style={styles.detailTitle}>Cameras</Text>
              <Text style={styles.detailValue}>
                {booking.cameraCount} {booking.cameraCount === 1 ? 'camera' : 'cameras'}
              </Text>
            </View>
          ) : null}
          <View style={styles.detailRow}>
            <Ionicons name="calendar" size={16} color={COLORS.accent} />
            <Text style={styles.detailTitle}>Date & Time</Text>
            <Text style={styles.detailValue}>
              {formatDate(eventDateObj)} at {formatTime(eventDateObj)}
            </Text>
          </View>
          <View style={styles.detailRow}>
            <Ionicons name="location" size={16} color={COLORS.accent} />
            <Text style={styles.detailTitle}>Location</Text>
            <Text style={styles.detailValue} numberOfLines={2}>{booking.eventLocation}</Text>
          </View>

          {dashboardUnlocked && booking.assignedPhotographerName && (
            <View style={[styles.detailRow, { marginTop: 12, borderTopWidth: 1, borderTopColor: '#2A2A3A', paddingTop: 12 }]}>
              <Ionicons name="person-circle" size={16} color={COLORS.accent} />
              <Text style={styles.detailTitle}>Photographer</Text>
              <Text style={[styles.detailValue, { color: COLORS.accent }]}>{booking.assignedPhotographerName}</Text>
            </View>
          )}
        </Card>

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
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionLabel}>LIVE TRACKING</Text>
            <LiveProgressTimeline progress={booking.progress} />
          </Card>
        )}

        {dashboardUnlocked && booking.assignedPhotographerId && (
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionLabel}>YOUR CREW</Text>
            <CrewContactReveal
              target={{ kind: 'booking', bookingId: booking.id }}
            />
          </Card>
        )}

        {dashboardUnlocked && (booking.album || booking.diskDelivery) && (
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionLabel}>POST-EVENT TRACKING</Text>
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
        )}

        {dashboardUnlocked && (
          <PaymentsSummary
            booking={booking}
            installments={installments}
            onPayInstallment={(inst) => void handlePayInstallment(inst)}
          />
        )}

        {dashboardUnlocked && booking.deliveryStatus === 'released' && (
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionLabel}>YOUR PHOTOS</Text>
            <Text style={styles.photosSubtitle}>{photos.length} photos delivered</Text>
            
            <View style={styles.photoGrid}>
              {photos.map((item, idx) => (
                <TouchableOpacity 
                  key={idx} 
                  activeOpacity={0.8}
                  onPress={() => {
                    setCurrentPhotoIndex(idx);
                    setViewerVisible(true);
                  }}
                >
                  <Image source={{ uri: item.url }} style={styles.photoThumb} />
                </TouchableOpacity>
              ))}
              {photos.length === 0 && (
                <Text style={{ color: '#888', marginTop: 10 }}>Preparing your digital album...</Text>
              )}
            </View>

            {photos.length > 0 && (
              <OutlineButton
                title={downloadingPhotos ? downloadProgress : "Download All Photos"}
                onPress={handleDownloadAll}
                disabled={downloadingPhotos}
                style={{ marginTop: 16 }}
              />
            )}
          </Card>
        )}

        {dashboardUnlocked && booking.deliveryStatus === 'released' && !hasRated && (
          <View
            onLayout={(e) => {
              ratingYRef.current = e.nativeEvent.layout.y;
            }}
          >
            <Card style={styles.sectionCard}>
              <Text style={styles.sectionLabel}>RATE YOUR EXPERIENCE</Text>
              <Text style={styles.ratingTitle}>
                How was your session with{' '}
                {booking.assignedPhotographerName || 'our team'}?
              </Text>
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
          </View>
        )}

        {dashboardUnlocked && hasRated && (
          <Card style={styles.sectionCard}>
            <Text style={styles.sectionLabel}>RATE YOUR EXPERIENCE</Text>
            <Text style={styles.ratedText}>
              You rated this session{' '}
              {Array(Math.max(1, displayedRatingScore)).fill('★').join('')}
            </Text>
          </Card>
        )}

        {(booking.status === 'delivered' || booking.status === 'completed') && (
          <View style={styles.rebookSection}>
            <Text style={styles.rebookTitle}>BOOK AGAIN</Text>
            <Text style={styles.rebookSubtitle}>Loved your experience? Book another session</Text>
            <OutlineButton
              title="Book Same Service"
              onPress={() => router.push({ pathname: '/(customer)/book', params: { serviceType: booking.serviceType } })}
            />
          </View>
        )}

        <Text style={styles.footerMeta}>
          #{booking.id.substring(0, 8).toUpperCase()}
          {booking.createdAt?.toDate
            ? ` · Booked ${formatDate(booking.createdAt.toDate())}`
            : ''}
        </Text>
      </ScrollView>

      {/* Full Screen Photo Viewer */}
      <Modal visible={viewerVisible} transparent animationType="fade">
        <View style={styles.viewerContainer}>
          <SafeAreaView style={styles.viewerHeader}>
            <TouchableOpacity hitSlop={{top:10, bottom:10, left:10, right:10}} onPress={() => setViewerVisible(false)}>
              <Ionicons name="close" size={28} color="white" />
            </TouchableOpacity>
            <Text style={styles.viewerCount}>
              {currentPhotoIndex + 1} / {photos.length}
            </Text>
            <View style={{width: 28}} />
          </SafeAreaView>

          <FlatList
            data={photos}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={currentPhotoIndex}
            getItemLayout={(_, index) => ({ length: SCREEN_WIDTH, offset: SCREEN_WIDTH * index, index })}
            onMomentumScrollEnd={(e) => {
              const newIndex = Math.floor(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
              setCurrentPhotoIndex(newIndex);
            }}
            renderItem={({ item }) => (
              <ZoomableImage url={item.url} />
            )}
            keyExtractor={(_, idx) => idx.toString()}
          />

          <SafeAreaView style={styles.viewerFooter}>
            <TouchableOpacity style={styles.viewerFooterBtn}>
              <Ionicons name="share-outline" size={24} color="white" />
              <Text style={styles.viewerFooterBtnText}>Share</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.viewerFooterBtn}
              onPress={() => handleDownloadSingle(photos[currentPhotoIndex].url)}
            >
              <Ionicons name="download-outline" size={24} color="white" />
              <Text style={styles.viewerFooterBtnText}>Download</Text>
            </TouchableOpacity>
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function QuotationBreakdown({ booking }: { booking: BookingDocument }) {
  const quotation = booking.quotation;
  const status = quotation?.status ?? 'draft';
  const [declining, setDeclining] = useState(false);

  const doDecline = async () => {
    setDeclining(true);
    try {
      await callFn('declineBookingQuotation', { bookingId: booking.id });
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
    <Card style={styles.sectionCard}>
      <Text style={styles.sectionLabel}>QUOTATION</Text>

      {(quotation.lineItems ?? []).map((li, i) => (
        <View key={i} style={styles.lineItemRow}>
          <Text style={styles.lineItemLabel}>{li.label}</Text>
          <Text style={styles.lineItemAmount}>
            {formatPrice(li.amount)}
          </Text>
        </View>
      ))}

      <View style={styles.lineItemDivider} />
      <View style={styles.lineItemRow}>
        <Text style={[styles.lineItemLabel, { fontFamily: FONTS.headingMedium }]}>
          Total
        </Text>
        <Text style={[styles.lineItemAmount, styles.lineItemTotal]}>
          {formatPrice(quotation.totalAmount ?? 0)}
        </Text>
      </View>

      {!!quotation.notes && (
        <Text style={styles.quotationNotes}>{quotation.notes}</Text>
      )}

      {status === 'accepted' && (
        <Text style={styles.acceptedText}>✓ Quotation accepted</Text>
      )}

      {status === 'sent' && (
        <TouchableOpacity
          onPress={confirmDecline}
          disabled={declining}
          style={styles.declineQuoteBtn}
          activeOpacity={0.7}
        >
          <Text style={styles.declineQuoteText}>
            {declining ? 'Declining…' : 'Not happy with this quote?'}
          </Text>
        </TouchableOpacity>
      )}
    </Card>
  );
}

function PaymentsSummary({
  booking,
  installments,
  onPayInstallment,
}: {
  booking: BookingDocument;
  installments: InstallmentDocument[];
  onPayInstallment: (inst: InstallmentDocument) => void;
}) {
  const usesV2 = !!booking.quotation;
  const total = booking.quotation?.totalAmount ?? booking.price ?? null;
  const advance = booking.advance;
  const advancePaid = usesV2 && advance?.status === 'paid';
  const paidInstallmentsSum = installments.reduce(
    (sum, i) => sum + (i.status === 'paid' ? i.amount ?? 0 : 0),
    0,
  );
  const remaining =
    total != null
      ? Math.max(
          0,
          total -
            (advancePaid ? advance?.paidAmount ?? advance?.amount ?? 0 : 0) -
            paidInstallmentsSum,
        )
      : null;

  return (
    <Card style={styles.sectionCard}>
      <Text style={styles.sectionLabel}>PAYMENTS</Text>

      {total != null && (
        <>
          <View style={styles.payStatusRow}>
            <Text style={styles.payStatusTitle}>Total</Text>
            <Text style={styles.amountText}>{formatPrice(total)}</Text>
          </View>
          <View style={styles.lineItemDivider} />
        </>
      )}

      {advancePaid && advance && (
        <>
          <View style={styles.payStatusRow}>
            <Text style={styles.payStatusTitle}>
              Advance{advance.percentage != null ? ` (${advance.percentage}%)` : ''} — paid
            </Text>
            <Text style={styles.amountPaidText}>
              {formatPrice(advance.paidAmount ?? advance.amount ?? 0)}
            </Text>
          </View>
        </>
      )}

      {!advancePaid && usesV2 && advance && (
        <View style={styles.payStatusRow}>
          <Text style={styles.payStatusTitle}>
            Advance{advance.percentage != null ? ` (${advance.percentage}%)` : ''}
          </Text>
          <Text style={styles.payStatusTitle}>
            {advance.status === 'requested'
              ? `${formatPrice(advance.amount ?? 0)} — due now`
              : 'Not requested yet'}
          </Text>
        </View>
      )}

      {!usesV2 && booking.paymentStatus === 'unpaid' && (
        <Text style={styles.paymentInfoText}>
          The studio will request your payment shortly. Nothing to do right now.
        </Text>
      )}

      {!usesV2 && booking.paymentStatus === 'requested' && (
        <>
          <View style={styles.payStatusRow}>
            <Text style={styles.payStatusTitle}>Amount due</Text>
            <Text style={styles.amountText}>{formatPrice(booking.price || 0)}</Text>
          </View>
          <Text style={styles.paymentInfoText}>
            Tap the Pay button at the top of this screen to complete it.
          </Text>
        </>
      )}

      {!usesV2 && booking.paymentStatus === 'paid' && (
        <>
          <View style={styles.payStatusRow}>
            <Text style={styles.payStatusTitle}>Amount paid</Text>
            <Text style={styles.amountPaidText}>{formatPrice(booking.price || 0)}</Text>
          </View>
          <Text style={styles.paymentSuccessText}>✓ Payment verified</Text>
        </>
      )}

      {installments.length > 0 && (
        <View style={{ marginTop: 6 }}>
          {installments.map((inst) => (
            <View key={inst.id} style={styles.installmentRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.installmentTitle}>
                  Installment {inst.installmentNumber}
                </Text>
                <Text style={styles.installmentSub}>
                  {formatPrice(inst.amount)}
                  {inst.dueDate?.toDate
                    ? ` • due ${formatDate(inst.dueDate.toDate())}`
                    : ''}
                </Text>
              </View>
              {inst.status === 'paid' ? (
                <Text style={[styles.installmentStatus, { color: '#10B981' }]}>
                  Paid
                </Text>
              ) : inst.status === 'requested' ? (
                <TouchableOpacity
                  onPress={() => onPayInstallment(inst)}
                  style={styles.installmentPayBtn}
                  activeOpacity={0.85}
                >
                  <Text style={styles.installmentPayText}>Pay now</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.installmentStatus}>Pending</Text>
              )}
            </View>
          ))}
        </View>
      )}

      {remaining != null && remaining > 0 && (
        <>
          <View style={styles.lineItemDivider} />
          <View style={styles.payStatusRow}>
            <Text style={styles.payStatusTitle}>Remaining</Text>
            <Text style={styles.amountText}>{formatPrice(remaining)}</Text>
          </View>
        </>
      )}

      <View style={styles.razorpayInfo}>
        <Ionicons name="lock-closed" size={12} color="#8A8A9A" />
        <Text style={styles.razorpayText}>Secure payments · UPI, cards, netbanking</Text>
      </View>
    </Card>
  );
}

function ZoomableImage({ url }: { url: string }) {
  return (
    <View style={{ width: SCREEN_WIDTH, flex: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Image
        source={{ uri: url }}
        style={styles.viewerImage}
        resizeMode="contain"
      />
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
  },
  heroCard: {
    marginBottom: 20,
  },
  footerMeta: {
    marginTop: 28,
    textAlign: 'center',
    fontSize: 11,
    fontFamily: FONTS.body,
    color: COLORS.textTertiary,
    letterSpacing: 0.6,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 60,
  },
  timelineWrapper: {
    marginBottom: 24,
  },
  sectionCard: {
    padding: 16,
    marginBottom: 12,
    backgroundColor: '#12121A',
    borderWidth: 1,
    borderColor: '#2A2A3A',
    borderRadius: 16,
  },
  sectionLabel: {
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    color: '#8A8A9A',
    letterSpacing: 1,
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  detailTitle: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
    width: 100,
    marginLeft: 10,
  },
  detailValue: {
    flex: 1,
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  payStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  payStatusTitle: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
  },
  amountText: {
    fontSize: 20,
    fontFamily: FONTS.heading,
    color: COLORS.accent,
  },
  amountPaidText: {
    fontSize: 20,
    fontFamily: FONTS.heading,
    color: '#10B981',
  },
  paymentInfoText: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
    fontStyle: 'italic',
  },
  paymentSuccessText: {
    fontSize: 12,
    fontFamily: FONTS.headingMedium,
    color: '#10B981',
    marginTop: 8,
  },
  lockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  lockedTitle: {
    fontSize: 14,
    fontFamily: FONTS.headingMedium,
    color: COLORS.accent,
    letterSpacing: 1,
  },
  lockedSubtitle: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  lineItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  lineItemLabel: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    flex: 1,
  },
  lineItemAmount: {
    fontSize: 14,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
    tabularNumber: true,
  } as any,
  lineItemTotal: {
    fontSize: 18,
    fontFamily: FONTS.heading,
  },
  lineItemDivider: {
    height: 1,
    backgroundColor: '#2A2A3A',
    marginVertical: 6,
  },
  quotationNotes: {
    marginTop: 12,
    padding: 12,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 8,
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  acceptedText: {
    fontSize: 13,
    fontFamily: FONTS.headingMedium,
    color: '#10B981',
    marginTop: 12,
  },
  declineQuoteBtn: {
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 4,
  },
  declineQuoteText: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: '#C95A4F',
  },
  lifecycleSpacer: {
    height: 1,
    backgroundColor: '#2A2A3A',
    marginVertical: 14,
  },
  installmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A3A',
  },
  installmentTitle: {
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
    fontSize: 13,
  },
  installmentSub: {
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  installmentStatus: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  installmentPayBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  installmentPayText: {
    color: '#0A0A0F',
    fontFamily: FONTS.bodySemiBold,
    fontSize: 12,
  },
  razorpayInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    gap: 4,
  },
  razorpayText: {
    fontSize: 12,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
  },
  photosSubtitle: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    marginBottom: 12,
    marginTop: -8,
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 3,
  },
  photoThumb: {
    width: (SCREEN_WIDTH - 40 - 32 - 6) / 3,
    height: (SCREEN_WIDTH - 40 - 32 - 6) / 3,
    borderRadius: 8,
  },
  ratingTitle: {
    fontSize: 15,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginBottom: 16,
  },
  ratedText: {
    fontSize: 18,
    color: COLORS.accent,
    textAlign: 'center',
  },
  rebookSection: {
    marginTop: 24,
    alignItems: 'center',
  },
  rebookTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  rebookSubtitle: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginBottom: 16,
    textAlign: 'center',
  },
  viewerContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  viewerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 20 : 0,
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  viewerCount: {
    color: 'white',
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
  },
  viewerImage: {
    width: SCREEN_WIDTH,
    height: '100%',
  },
  viewerFooter: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  viewerFooterBtn: {
    alignItems: 'center',
  },
  viewerFooterBtnText: {
    color: 'white',
    fontSize: 12,
    fontFamily: FONTS.body,
    marginTop: 4,
  },
});
