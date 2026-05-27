import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants';
import type { BookingStatus } from '../types';

interface BookingTimelineProps {
  status: BookingStatus;
}

const STEPS: { id: BookingStatus; label: string }[] = [
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
  { id: 'delivered', label: 'Delivered' },
];

export default function BookingTimeline({ status }: BookingTimelineProps) {
  const currentStepIndex = STEPS.findIndex((s) => s.id === status);
  const safeIndex = currentStepIndex === -1 ? 0 : currentStepIndex;

  const pulseScale = useRef(new Animated.Value(1)).current;
  const pulseOpacity = useRef(new Animated.Value(0.8)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(pulseScale, {
            toValue: 1.5,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseScale, {
            toValue: 1,
            duration: 1000,
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.timing(pulseOpacity, {
            toValue: 0,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseOpacity, {
            toValue: 0.8,
            duration: 1000,
            useNativeDriver: true,
          }),
        ]),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseScale, pulseOpacity]);

  return (
    <View style={styles.card}>
      <View style={styles.timelineRow}>
        {STEPS.map((step, index) => {
          const isCompleted = index < safeIndex;
          const isCurrent = index === safeIndex;
          const isFuture = index > safeIndex;
          const isLast = index === STEPS.length - 1;

          return (
            <View key={step.id} style={styles.stepContainer}>
              <View style={styles.nodeWrapper}>
                {/* Connecting Line (drawn under to the next step) */}
                {!isLast && (
                  <View style={[styles.line, { backgroundColor: isCompleted || isCurrent ? COLORS.accent : '#2A2A3A' }]} />
                )}

                {/* Pulsing ring for current statys */}
                {isCurrent && (
                  <Animated.View
                    style={[
                      styles.pulseRing,
                      {
                        transform: [{ scale: pulseScale }],
                        opacity: pulseOpacity,
                      },
                    ]}
                  />
                )}

                {/* Node Circle */}
                <View
                  style={[
                    styles.circle,
                    isCompleted && styles.circleCompleted,
                    isCurrent && styles.circleCurrent,
                    isFuture && styles.circleFuture,
                  ]}
                >
                  {isCompleted && (
                    <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                  )}
                </View>
              </View>

              <Text
                style={[
                  styles.label,
                  (isCompleted || isCurrent) && styles.labelActive,
                ]}
                numberOfLines={2}
              >
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#12121A',
    borderRadius: 16,
    paddingVertical: 20,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#2A2A3A',
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  stepContainer: {
    alignItems: 'center',
    flex: 1,
    position: 'relative',
  },
  nodeWrapper: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 8,
    position: 'relative',
    height: 24,
    justifyContent: 'center',
  },
  line: {
    position: 'absolute',
    top: 11, // half of 24 slightly adjusted
    left: '50%',
    width: '100%',
    height: 2,
    zIndex: 0,
  },
  pulseRing: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: COLORS.accent,
    zIndex: 1,
  },
  circle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
    borderWidth: 2,
  },
  circleCompleted: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  circleCurrent: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  circleFuture: {
    backgroundColor: '#12121A',
    borderColor: '#2A2A3A',
  },
  label: {
    fontSize: 10,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
    textAlign: 'center',
    maxWidth: 60,
  },
  labelActive: {
    color: COLORS.textPrimary,
    fontFamily: FONTS.bodyMedium,
  },
});
