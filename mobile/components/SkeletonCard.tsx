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
  list: { padding: 16, gap: 10 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.borderSubtle,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 12,
  },
  iconPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.secondary,
  },
  headerTextCol: {
    flex: 1,
    gap: 6,
  },
  titleBar: {
    height: 14,
    width: '70%',
    backgroundColor: COLORS.secondary,
    borderRadius: 6,
  },
  subtitleBar: {
    height: 10,
    width: '45%',
    backgroundColor: COLORS.secondary,
    borderRadius: 4,
  },
  badgePlaceholder: {
    height: 24,
    width: 70,
    backgroundColor: COLORS.secondary,
    borderRadius: 12,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.borderSubtle,
    marginBottom: 14,
  },
  line: {
    height: 10,
    backgroundColor: COLORS.secondary,
    borderRadius: 4,
    marginBottom: 8,
  },
});
