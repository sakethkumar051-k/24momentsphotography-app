import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { STATUS_COLORS, STATUS_LABELS, PAYMENT_STATUS_COLORS, PAYMENT_STATUS_LABELS, FONTS, MAX_FONT_SCALE } from '../constants';
import type { BookingStatus, PaymentStatus } from '../types';

interface StatusBadgeProps {
  status: BookingStatus;
}

interface PaymentBadgeProps {
  status: PaymentStatus;
  amount?: number | null;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const color = STATUS_COLORS[status];
  return (
    <View style={[styles.badge, { backgroundColor: `${color}24` }]}>
      <Text style={[styles.label, { color }]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>{STATUS_LABELS[status]}</Text>
    </View>
  );
}

export function PaymentBadge({ status, amount }: PaymentBadgeProps) {
  const color = PAYMENT_STATUS_COLORS[status];
  let label = PAYMENT_STATUS_LABELS[status];
  if (status === 'requested' && amount) {
    label = `Due ₹${(amount / 100).toLocaleString('en-IN')}`;
  } else if (status === 'paid' && amount) {
    label = `Paid ₹${(amount / 100).toLocaleString('en-IN')}`;
  }

  return (
    <View style={[styles.badge, { backgroundColor: `${color}24` }]}>
      <Text style={[styles.label, { color }]} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 9999,
    alignSelf: 'flex-start',
  },
  label: {
    fontSize: 12.5,
    fontFamily: FONTS.bodySemiBold,
  },
});
