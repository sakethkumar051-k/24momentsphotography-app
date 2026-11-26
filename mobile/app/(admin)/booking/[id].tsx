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
    <SafeAreaView style={styles.container}>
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
              <Text style={styles.title}>
                {serviceTypeLabel(booking.serviceType)}
              </Text>
              <StatusBadge status={booking.status} size="md" />
            </View>
            <Text style={styles.customer}>{booking.customerName}</Text>
            <Text style={styles.meta}>
              {eventDate
                ? `${formatDate(eventDate)} · ${formatTime(eventDate)}`
                : 'Date not set'}
            </Text>
            <Text style={styles.meta}>{booking.eventLocation}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionLabel}>PAYMENT</Text>
            <View style={styles.row}>
              <Text style={styles.key}>Balance</Text>
              <Text style={styles.val}>{PAYMENT_STATUS_LABELS[booking.paymentStatus] ?? humanize(booking.paymentStatus)}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.key}>Quoted</Text>
              <Text style={styles.val}>
                {formatPrice(booking.quotation?.totalAmount ?? booking.price)}
              </Text>
            </View>
            <View style={[styles.row, { borderBottomWidth: 0 }]}>
              <Text style={styles.key}>Advance</Text>
              <Text style={styles.val}>
                {formatPrice(
                  booking.advance?.paidAmount ?? booking.advance?.amount ?? null,
                )}{' '}
                · {booking.advance?.status ? ADVANCE_LABELS[booking.advance.status] ?? humanize(booking.advance.status) : '—'}
              </Text>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionLabel}>ASSIGNED PHOTOGRAPHER</Text>
            <Text style={styles.photographer}>
              {booking.assignedPhotographerName || 'Not assigned yet'}
            </Text>
            <Text style={styles.note}>
              Detailed wedding crew planning is on the studio website.
            </Text>
          </View>

          <ProgressStageControl
            progress={booking.progress}
            target={{ kind: 'booking', bookingId: booking.id }}
          />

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
            style={{ marginTop: 16 }}
          />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 16, paddingBottom: 110 },
  hero: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 14,
    gap: 6,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  title: {
    flex: 1,
    fontSize: 20,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
  },
  customer: {
    fontSize: 16,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  meta: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 14,
  },
  sectionLabel: {
    fontSize: 11,
    letterSpacing: 1.4,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 12,
  },
  key: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  val: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
    textTransform: 'capitalize',
  },
  photographer: {
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  note: {
    fontSize: 12,
    fontFamily: FONTS.body,
    color: COLORS.textTertiary,
    lineHeight: 18,
  },
});
