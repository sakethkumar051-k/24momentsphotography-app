import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { STATUS_COLORS, STATUS_LABELS, PAYMENT_STATUS_COLORS, PAYMENT_STATUS_LABELS } from '../constants';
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
    <View style={[styles.badge, { backgroundColor: `${color}15` }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.label, { color }]}>{STATUS_LABELS[status]}</Text>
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
    <View style={[styles.badge, { backgroundColor: `${color}15` }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.label, { color }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginRight: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
});
