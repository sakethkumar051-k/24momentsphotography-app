import { serviceTypeLabel } from '../../../lib/serviceTypeLabel';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { db } from '../../../lib/firebase';
import ProgressStageControl from '../../../components/ProgressStageControl';
import {
  ScreenHeader,
  StatusBadge,
  GoldButton,
  EmptyState,
} from '../../../components/ui';
import {
  COLORS,
  FONTS,
  MAX_FONT_SCALE,
  RADIUS,
  formatDate,
  formatTime,
  formatPrice,
  SERVICE_TYPE_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../../constants';
import type { BookingDocument } from '../../../types';

const ADVANCE_LABELS: Record<string, string> = {
  not_requested: 'Not requested',
  requested: 'Requested',
  paid: 'Paid',
};

function humanize(value: string | null | undefined): string {
  if (!value) return '—';
  const text = String(value).replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function DetailRow({ label, value, first }: { label: string; value: string; first?: boolean }) {
  return (
    <View style={[styles.row, !first && styles.rowDivider]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.key} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
      <Text style={styles.val} maxFontSizeMultiplier={MAX_FONT_SCALE}>{value}</Text>
    </View>
  );
}

export default function AdminBookingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const {
    data: booking,
    isLoading,
    isRefetching,
    refetch,
    error,
  } = useQuery({
    queryKey: ['admin-booking', id],
    queryFn: async () => {
      if (!id) return null;
      const snap = await getDoc(doc(db, 'bookings', id));
      if (!snap.exists()) return null;
      return { id: snap.id, ...snap.data() } as BookingDocument;
    },
    enabled: !!id,
  });

  const eventDate = booking?.eventDate?.toDate?.();

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScreenHeader title="Booking" onBack={() => router.back()} />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.accent} size="large" />
        </View>
      ) : error || !booking ? (
        <EmptyState
          title={error ? "Couldn’t load the booking" : "Booking not found"}
          subtitle={error ? "Try again to load the booking." : "This booking may have been removed"}
          actionLabel={error ? "Try again" : undefined}
          onAction={() => void refetch()}
          icon="alert-circle-outline"
        />
      ) : (
        <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => refetch()}
              tintColor={COLORS.accent}
            />
          }
        >
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {serviceTypeLabel(booking.serviceType)}
              </Text>
              <StatusBadge status={booking.status} size="md" />
            </View>
            <Text style={styles.customer} maxFontSizeMultiplier={MAX_FONT_SCALE}>{booking.customerName}</Text>
            <View style={styles.metaRow}>
              <Ionicons name="calendar-outline" size={16} color={COLORS.textTertiary} />
              <Text style={styles.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {eventDate
                  ? `${formatDate(eventDate)} · ${formatTime(eventDate)}`
                  : 'Date not set'}
              </Text>
            </View>
            {booking.eventLocation ? (
              <View style={styles.metaRow}>
                <Ionicons name="location-outline" size={16} color={COLORS.textTertiary} />
                <Text style={styles.meta} maxFontSizeMultiplier={MAX_FONT_SCALE}>{booking.eventLocation}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Payment
          </Text>
          <View style={styles.card}>
            <DetailRow
              first
              label="Balance"
              value={PAYMENT_STATUS_LABELS[booking.paymentStatus] ?? humanize(booking.paymentStatus)}
            />
            <DetailRow
              label="Quoted"
              value={formatPrice(booking.quotation?.totalAmount ?? booking.price)}
            />
            <DetailRow
              label="Advance"
              value={`${formatPrice(
                booking.advance?.paidAmount ?? booking.advance?.amount ?? null,
              )} · ${booking.advance?.status ? ADVANCE_LABELS[booking.advance.status] ?? humanize(booking.advance.status) : '—'}`}
            />
          </View>

          <Text style={styles.sectionTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Assigned photographer
          </Text>
          <View style={[styles.card, styles.cardPadded]}>
            <View style={styles.personRow}>
              <View style={styles.avatar}>
                <Ionicons name="camera-outline" size={20} color={COLORS.textPrimary} />
              </View>
              <Text style={styles.photographer} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {booking.assignedPhotographerName || 'Not assigned yet'}
              </Text>
            </View>
            <Text style={styles.note} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Detailed wedding crew planning is on the studio website.
            </Text>
          </View>

          <ProgressStageControl
            progress={booking.progress}
            target={{ kind: 'booking', bookingId: booking.id }}
          />

        </ScrollView>
        <View style={styles.footer}>
          <GoldButton
            title="Assign work"
            onPress={() =>
              router.push({
                pathname: '/(admin)/assign-work',
                params: {
                  parentType: 'booking',
                  parentId: booking.id,
                  bookingId: booking.id,
                },
              })
            }
            size="lg"
          />
        </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 20, paddingBottom: 32 },
  hero: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 20,
    gap: 8,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 2,
  },
  title: {
    flex: 1,
    fontSize: 24,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  customer: {
    fontSize: 16.5,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: {
    flex: 1,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginTop: 28,
    marginBottom: 12,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  cardPadded: { paddingVertical: 18, marginBottom: 28 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 52,
    paddingVertical: 14,
    gap: 12,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  key: {
    fontSize: 13.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  val: {
    flex: 1,
    textAlign: 'right',
    fontSize: 15,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photographer: {
    flex: 1,
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  note: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    lineHeight: 20,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: COLORS.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
});
