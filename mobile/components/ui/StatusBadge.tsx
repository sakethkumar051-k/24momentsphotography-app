import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { BookingStatus, PaymentStatus } from '../../types';
import {
  STATUS_COLORS,
  STATUS_LABELS,
  PAYMENT_STATUS_COLORS,
  PAYMENT_STATUS_LABELS,
  FONTS,
  MAX_FONT_SCALE,
} from '../../constants';

type StatusValue = BookingStatus | PaymentStatus;

interface StatusBadgeProps {
  status: StatusValue;
  size?: 'sm' | 'md';
}

const BOOKING_STATUSES: BookingStatus[] = [
  'pending',
  'confirmed',
  'in_progress',
  'completed',
  'delivered',
  'declined',
  'cancelled',
];

function isBookingStatus(status: StatusValue): status is BookingStatus {
  return BOOKING_STATUSES.includes(status as BookingStatus);
}

function getStatusColor(status: StatusValue): string {
  if (isBookingStatus(status)) {
    return STATUS_COLORS[status];
  }
  return PAYMENT_STATUS_COLORS[status as PaymentStatus];
}

function getStatusLabel(status: StatusValue): string {
  if (isBookingStatus(status)) {
    return STATUS_LABELS[status];
  }
  return PAYMENT_STATUS_LABELS[status as PaymentStatus];
}

export default function StatusBadge({ status, size = 'md' }: StatusBadgeProps) {
  const color = getStatusColor(status) ?? '#9D9BA4';
  const label = getStatusLabel(status) ?? String(status);
  const isSm = size === 'sm';

  // Pill with a tonal background and a readable, sentence-case label.
  return (
    <View
      accessibilityLabel={`Status: ${label}`}
      style={[
        styles.badge,
        {
          backgroundColor: `${color}24`,
          paddingHorizontal: isSm ? 10 : 12,
          paddingVertical: isSm ? 4 : 6,
        },
      ]}
    >
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        style={[styles.label, { color, fontSize: isSm ? 12.5 : 13 }]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 9999,
  },
  label: {
    fontFamily: FONTS.bodySemiBold,
  },
});
