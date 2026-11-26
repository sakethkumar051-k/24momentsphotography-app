import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated } from 'react-native';
import { COLORS } from '../constants';

interface SkeletonCardProps {
  lines?: number;
}

export function SkeletonCard({ lines = 3 }: SkeletonCardProps) {
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.6,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 900,
          useNativeDriver: true,
        }),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  return (
    <Animated.View style={[styles.card, { opacity }]}>
      <View style={styles.headerRow}>
        <View style={styles.iconPlaceholder} />
        <View style={styles.headerTextCol}>
          <View style={styles.titleBar} />
          <View style={styles.subtitleBar} />
        </View>
        <View style={styles.badgePlaceholder} />
      </View>
      <View style={styles.divider} />
      {Array.from({ length: lines }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.line,
            { width: i === lines - 1 ? '50%' : i === 0 ? '85%' : '70%' },
          ]}
        />
      ))}
    </Animated.View>
  );
}

export function SkeletonList({ count = 3 }: { count?: number }) {
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonCard key={i} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { padding: 20, gap: 12 },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 12,
  },
  iconPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevatedHi,
  },
  headerTextCol: {
    flex: 1,
    gap: 6,
  },
  titleBar: {
    height: 14,
    width: '70%',
    backgroundColor: COLORS.bgElevatedHi,
    borderRadius: 6,
  },
  subtitleBar: {
    height: 10,
    width: '45%',
    backgroundColor: COLORS.bgElevatedHi,
    borderRadius: 4,
  },
  badgePlaceholder: {
    height: 24,
    width: 70,
    backgroundColor: COLORS.bgElevatedHi,
    borderRadius: 12,
  },
  divider: {
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.bgElevated,
    marginBottom: 14,
  },
  line: {
    height: 10,
    backgroundColor: COLORS.bgElevatedHi,
    borderRadius: 4,
    marginBottom: 8,
  },
});
