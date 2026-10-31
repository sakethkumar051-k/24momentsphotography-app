import React, { useState, useEffect, useRef } from 'react';
import StudioUpiDetails from '../../../../components/StudioUpiDetails';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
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
import { openStudioPdf } from '../../../../lib/studio-pdf';
import { callFn } from '../../../../lib/callFn';
import { Ionicons } from '@expo/vector-icons';
import { downloadMediaFile, removeMediaFile } from '../../../../lib/media-files';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';

import { useAuth } from '../../../../hooks/useAuth';
import { db } from '../../../../lib/firebase';
import {
  Card,
  ScreenHeader,
  NextStepHero,
  OutlineButton,
  GoldButton,
  HelpCard,
} from '../../../../components/ui';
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
  SERVICE_TYPE_LABELS,
  TYPE,
  formatDate,
  formatTime,
  formatPrice,
} from '../../../../constants';
import type { BookingDocument, InstallmentDocument } from '../../../../types';
import { log } from '@/lib/log';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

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
  const [viewerVisible, setViewerVisible] = useState(false);
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);
  const [downloadingPhotos, setDownloadingPhotos] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState('');

  // Rating State
  const [existingRating, setExistingRating] = useState<number | null>(null);
  const [hasSubmittedRating, setHasSubmittedRating] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const savingMedia = useRef(false);
  const sharingMedia = useRef(false);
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
    setViewerVisible(false);
    if (!id || booking?.deliveryStatus !== 'released') return;
    return onSnapshot(
      query(collection(db, 'deliveries'), where('bookingId', '==', id), where('released', '==', true)),
      snap => {
        const urls = snap.docs.flatMap(record => (record.data().photoUrls ?? []) as string[]);
        setPhotos([...new Set(urls)].map((url, index) => ({ id: String(index), url })));
        setCurrentPhotoIndex(0);
        setViewerVisible(false);
        setPhotosError(false);
      },
      error => { log.warn('delivery listener failed', error); setPhotosError(true); setPhotos([]); },
    );
  }, [id, booking?.deliveryStatus, retry]);

  const requestMediaPermissions = async () => {
    const { status } = await MediaLibrary.requestPermissionsAsync(true);
    return status === 'granted';
  };

  const savePhotos = async (urls: string[]) => {
    if (!urls.length || savingMedia.current) return;
    savingMedia.current = true;
    setDownloadingPhotos(true);
    try {
      if (!(await requestMediaPermissions())) {
        Alert.alert('Photo access needed', 'Allow photo access in phone settings to save your delivery.');
        return;
      }
      let succeeded = 0;
      for (let index = 0; index < urls.length; index++) {
        let uri: string | undefined;
        try {
          setDownloadProgress(`Saving ${index + 1} of ${urls.length}…`);
          uri = await downloadMediaFile(urls[index], `photo_${Date.now()}_${index}.jpg`);
          await MediaLibrary.saveToLibraryAsync(uri);
          succeeded++;
        } catch (error) { log.warn('Photo save failed', error); }
        finally { if (uri) await removeMediaFile(uri); }
      }
      Alert.alert(succeeded === urls.length ? 'Photos saved' : 'Some photos could not save',
        `Saved ${succeeded} of ${urls.length} photo${urls.length === 1 ? '' : 's'} to your gallery.${succeeded < urls.length ? ' Check your connection and try the remaining photos again.' : ''}`);
    } catch (error) {
      Alert.alert('Could not save photos', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      savingMedia.current = false;
      setDownloadingPhotos(false);
      setDownloadProgress('');
    }
  };

  const handleDownloadAll = () => savePhotos(photos.map(photo => photo.url));
  const handleDownloadSingle = (url: string) => savePhotos([url]);

  const handleSharePhoto = async (url: string) => {
    if (sharingMedia.current) return;
    sharingMedia.current = true;
    setSharing(true);
    let uri: string | undefined;
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing not available', 'Use Download to save this photo, then share it from your gallery.');
        return;
      }
      uri = await downloadMediaFile(url, `share_${Date.now()}.jpg`);
      await Sharing.shareAsync(uri, { mimeType: 'image/jpeg' });
    } catch (error) {
      log.warn('Share photo failed', error);
      Alert.alert('Could not share', error instanceof Error ? error.message : 'Please check your connection and try again.');
    } finally {
      if (uri) await removeMediaFile(uri);
      sharingMedia.current = false;
      setSharing(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.accent} />
      </View>
    );
  }

  if (!booking || loadError) return (
    <SafeAreaView style={styles.loadingContainer}>
      <Text style={{ color: COLORS.textPrimary, textAlign: 'center', padding: 24 }}>{loadError || 'Booking unavailable.'}</Text>
      <OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} />
      <OutlineButton title="Go back" onPress={() => router.back()} style={{ marginTop: 12 }} />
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
        return 'Review & Accept Quotation';
      case 'rate':
        return 'Share Your Feedback';
      default:
        return undefined;
    }
  })();

  const heroBusy = false;

  // A declined request is closed: explain why, offer rebooking, hide everything else.
  if (booking.status === 'declined') {
    return (
      <SafeAreaView style={styles.container}>
        <ScreenHeader
          title={serviceTypeLabel(booking.serviceType)}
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
        title={serviceTypeLabel(booking.serviceType)}
        onBack={() => router.back()}
        rightAction={
          <TouchableOpacity
            onPress={() =>
              router.push(`/(customer)/booking/${booking.id}/chat` as never)
            }
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Open studio chat"
          >
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={22}
              color={COLORS.accent}
            />
          </TouchableOpacity>
        }
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.timelineWrapper}>
          <BookingTimeline status={booking.status} />
        </View>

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
            <Text style={styles.quietNextTitle}>{nextStep.title}</Text>
            {!!nextStep.body && (
              <Text style={styles.quietNextBody}>{nextStep.body}</Text>
            )}
          </View>
        )}

        <Card style={styles.sectionCard}>
          <Text style={styles.sectionLabel}>EVENT DETAILS</Text>
          <View style={styles.detailRow}>
            <Ionicons name="camera" size={16} color={COLORS.accent} />
            <Text style={styles.detailTitle}>Service</Text>
            <Text style={styles.detailValue}>{booking.customLabel || serviceTypeLabel(booking.serviceType)}</Text>
          </View>
          <Text style={styles.quotationNotes}>{requirementsSummary(booking.serviceRequirements)}{booking.coverageSide ? ` · ${booking.coverageSide} side` : ''}</Text>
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

        {dashboardUnlocked && installmentsError && <Card style={styles.sectionCard}><Text style={{ color: COLORS.error }}>Could not load payment details.</Text><OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} /></Card>}
        {dashboardUnlocked && !installmentsError && (
          <PaymentsSummary
            booking={booking}
            installments={installments}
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
              {photosError && <View><Text style={{ color: COLORS.error }}>Could not load your photos.</Text><OutlineButton title="Try again" onPress={() => setRetry(value => value + 1)} /></View>}
              {photos.length === 0 && !photosError && (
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
              {Array(Math.max(1, Math.min(5, Math.round(displayedRatingScore)))).fill('★').join('')}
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

        <ChangeRequestCard
          parentType="booking"
          parentId={booking.id}
          visible={
            !(['delivered', 'declined', 'cancelled'] as string[]).includes(
              booking.status,
            )
          }
        />

        <Card style={styles.sectionCard}>
          <Text style={styles.sectionLabel}>RECEIPTS</Text>
          <Text style={styles.paymentInfoText}>
            Payment receipts for this photography session.
          </Text>
          <OutlineButton
            title="Download receipts PDF"
            icon="download-outline"
            loading={receiptLoading}
            onPress={async () => {
              setReceiptLoading(true);
              await openStudioPdf('receipt', {
                parentType: 'booking',
                parentId: booking.id,
              });
              setReceiptLoading(false);
            }}
            style={{ marginTop: 10 }}
          />
        </Card>

        <Card style={styles.sectionCard}>
          <Text style={styles.sectionLabel}>MESSAGE THE STUDIO</Text>
          <Text style={styles.paymentInfoText}>
            Questions about your session — we&apos;re one message away.
          </Text>
          <OutlineButton
            title="Open Chat"
            onPress={() =>
              router.push(`/(customer)/booking/${booking.id}/chat` as never)
            }
            icon="chatbubbles-outline"
            style={{ marginTop: 10 }}
          />
        </Card>

        <HelpCard
          context={`quotation help for my ${serviceTypeLabel(booking.serviceType)} booking #${booking.id.substring(0, 8).toUpperCase()}`}
          style={styles.helpBlock}
        />

        <Text style={styles.footerMeta}>
          #{booking.id.substring(0, 8).toUpperCase()}
          {booking.createdAt?.toDate
            ? ` · Booked ${formatDate(booking.createdAt.toDate())}`
            : ''}
        </Text>
      </ScrollView>

      {/* Full Screen Photo Viewer */}
      <Modal visible={viewerVisible} transparent animationType="fade" onRequestClose={() => setViewerVisible(false)}>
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

          {viewerVisible && photos.length > 0 && <FlatList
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
          />}

          <SafeAreaView style={styles.viewerFooter}>
            <TouchableOpacity
              style={styles.viewerFooterBtn}
              disabled={sharing || !photos[currentPhotoIndex]}
              onPress={() =>
                photos[currentPhotoIndex] && handleSharePhoto(photos[currentPhotoIndex].url)
              }
              accessibilityRole="button"
              accessibilityLabel="Share this photo"
            >
              {sharing ? (
                <ActivityIndicator color="white" />
              ) : (
                <Ionicons name="share-outline" size={24} color="white" />
              )}
              <Text style={styles.viewerFooterBtnText}>Share</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.viewerFooterBtn}
              disabled={downloadingPhotos || !photos[currentPhotoIndex]}
              onPress={() => photos[currentPhotoIndex] && handleDownloadSingle(photos[currentPhotoIndex].url)}
            >
              <Ionicons name="download-outline" size={24} color="white" />
              <Text style={styles.viewerFooterBtnText}>{downloadingPhotos ? 'Saving…' : 'Download'}</Text>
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
    <Card style={styles.sectionCard}>
      <Text style={styles.sectionLabel}>QUOTATION</Text>
      <Text style={styles.quotationNotes}>Version {quotation.version ?? 0} · {status}</Text>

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
        <>
          <Text style={styles.quotationHelp}>
            Accepting does not charge you anything. We will ask for the booking
            amount after this.
          </Text>
          <GoldButton
            title="Accept this price"
            onPress={confirmAccept}
            loading={accepting}
            disabled={declining}
            style={{ marginTop: 14 }}
          />
          <TouchableOpacity
            onPress={confirmDecline}
            disabled={declining || accepting}
            style={styles.declineQuoteBtn}
            activeOpacity={0.7}
          >
            <Text style={styles.declineQuoteText}>
              {declining ? 'Sending…' : 'Price is too high — ask for a new one'}
            </Text>
          </TouchableOpacity>
        </>
      )}
    </Card>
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

  return (
    <Card style={styles.sectionCard}>
      <Text style={styles.sectionLabel}>PAYMENTS</Text>
      <StudioUpiDetails />
      {noCharge ? (
        <Text style={styles.paymentSuccessText}>No payment due</Text>
      ) : fullyPaid ? (
        <Text style={styles.paymentSuccessText}>✓ Paid in full — cash received at the studio</Text>
      ) : null}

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

      {!noCharge && !advancePaid && usesV2 && advance && (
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
          The studio will tell you how much cash to bring. Nothing to pay in the app.
        </Text>
      )}

      {!usesV2 && booking.paymentStatus === 'requested' && (
        <>
          <View style={styles.payStatusRow}>
            <Text style={styles.payStatusTitle}>Amount due</Text>
            <Text style={styles.amountText}>{formatPrice(booking.price || 0)}</Text>
          </View>
          <Text style={styles.paymentInfoText}>
            Pay this amount in cash at the studio. There is no online payment in the app.
          </Text>
        </>
      )}

      {!usesV2 && booking.paymentStatus === 'paid' && (
        <>
          <View style={styles.payStatusRow}>
            <Text style={styles.payStatusTitle}>Amount paid</Text>
            <Text style={styles.amountPaidText}>{formatPrice(booking.price || 0)}</Text>
          </View>
          <Text style={styles.paymentSuccessText}>✓ Cash received</Text>
        </>
      )}

      {!noCharge && installments.length > 0 && (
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
                <Text style={styles.installmentStatus}>Pay in cash</Text>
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

      <View style={styles.cashInfo}>
        <Ionicons name="cash-outline" size={12} color="#8A8A9A" />
        <Text style={styles.cashInfoText}>
          Pay the studio in cash. There is no online payment in the app.
        </Text>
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
  quietNext: {
    marginBottom: 20,
    padding: 16,
    borderRadius: 16,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quietNextTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.section,
    color: COLORS.textPrimary,
  },
  quietNextBody: {
    marginTop: 6,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 22,
    color: COLORS.textSecondary,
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
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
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
  helpBlock: {
    marginHorizontal: 16,
    marginTop: 20,
  },
  quotationHelp: {
    marginTop: 14,
    fontSize: TYPE.bodySm,
    lineHeight: 21,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  declineQuoteBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    marginTop: 6,
  },
  declineQuoteText: {
    fontSize: TYPE.bodySm,
    fontFamily: FONTS.bodyMedium,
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
  cashInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    gap: 4,
  },
  cashInfoText: {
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
