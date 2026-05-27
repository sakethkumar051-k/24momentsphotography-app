import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { BookingStatus, PaymentStatus } from '../../types';
import {
  STATUS_COLORS,
  STATUS_LABELS,
  PAYMENT_STATUS_COLORS,
  PAYMENT_STATUS_LABELS,
  FONTS,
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
  const color = getStatusColor(status);
  const label = getStatusLabel(status);
  const isSm = size === 'sm';

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: `${color}14`,
          paddingHorizontal: isSm ? 8 : 10,
          paddingVertical: isSm ? 3 : 5,
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text
        style={[
          styles.label,
          {
            color,
            fontSize: isSm ? 11 : 12,
            fontFamily: FONTS.bodyMedium,
          },
        ]}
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
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    letterSpacing: 0.2,
  },
});
