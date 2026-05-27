import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../constants';

interface StarRatingProps {
  rating: number;
  onRate?: (rating: 1 | 2 | 3 | 4 | 5) => void;
  size?: number;
  readonly?: boolean;
}

export function StarRating({ rating, onRate, size = 32, readonly = false }: StarRatingProps) {
  return (
    <View style={styles.container}>
      {([1, 2, 3, 4, 5] as const).map((star) => (
        <TouchableOpacity
          key={star}
          disabled={readonly}
          onPress={() => onRate?.(star)}
          activeOpacity={readonly ? 1 : 0.6}
          style={styles.starButton}
        >
          <Ionicons
            name={star <= rating ? 'star' : 'star-outline'}
            size={size}
            color={star <= rating ? '#F59E0B' : COLORS.textMuted}
          />
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  starButton: {
    padding: 2,
  },
});
