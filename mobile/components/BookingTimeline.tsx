import React from 'react';
import { View, StyleSheet, ViewStyle } from 'react-native';
import type { BookingStatus } from '../types';
import ProgressBar from './ui/ProgressBar';

interface BookingTimelineProps {
  status: BookingStatus;
  style?: ViewStyle;
}

// Plain-language names for each stage of a booking.
const STEPS: { id: BookingStatus; label: string }[] = [
  { id: 'pending', label: 'Request sent' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'in_progress', label: 'Shoot day' },
  { id: 'completed', label: 'Editing' },
  { id: 'delivered', label: 'Photos ready' },
];

/** Thin progress bar + "Step N of 5 · Name" for a booking's journey. */
export default function BookingTimeline({ status, style }: BookingTimelineProps) {
  const index = STEPS.findIndex((s) => s.id === status);
  const safeIndex = index === -1 ? 0 : index;
  return (
    <View style={[styles.wrap, style]}>
      <ProgressBar
        step={safeIndex + 1}
        total={STEPS.length}
        label={STEPS[safeIndex].label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {},
});
