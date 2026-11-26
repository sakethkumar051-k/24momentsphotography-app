import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { COLORS, FONTS, MAX_FONT_SCALE } from '../../constants';

interface ProgressBarProps {
  /** 1-based current step. */
  step: number;
  total: number;
  /** Name of the current step, shown as "Step N of M · Name". */
  label?: string;
  /** Hide the caption line and show only the bar. */
  hideCaption?: boolean;
  /** Override the fill colour (defaults to gold). */
  color?: string;
  style?: ViewStyle;
}

/**
 * Thin 6px progress bar with one line of context. Used instead of rows of
 * status dots wherever we show "where is this job right now".
 */
export default function ProgressBar({
  step,
  total,
  label,
  hideCaption,
  color = COLORS.accent,
  style,
}: ProgressBarProps) {
  const safeTotal = Math.max(1, total);
  const clamped = Math.min(Math.max(step, 0), safeTotal);
  const pct = `${Math.round((clamped / safeTotal) * 100)}%` as const;
  const caption = `Step ${Math.max(clamped, 1)} of ${safeTotal}${label ? ` · ${label}` : ''}`;

  return (
    <View
      style={style}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={caption}
      accessibilityValue={{ min: 0, max: safeTotal, now: clamped }}
    >
      <View style={styles.track}>
        <View style={[styles.fill, { width: pct, backgroundColor: color }]} />
      </View>
      {!hideCaption && (
        <Text style={styles.caption} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {caption}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.bgElevatedHi,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    borderRadius: 3,
  },
  caption: {
    marginTop: 8,
    fontFamily: FONTS.bodyMedium,
    fontSize: 13.5,
    color: COLORS.textSecondary,
  },
});
