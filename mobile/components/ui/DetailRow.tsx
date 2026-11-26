import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { COLORS, FONTS, MAX_FONT_SCALE } from '../../constants';

interface DetailRowProps {
  label: string;
  value?: React.ReactNode;
  /** Draw a hairline above this row (skip for the first row in a card). */
  divider?: boolean;
  /** Emphasise the value (totals). */
  strong?: boolean;
  valueColor?: string;
  style?: ViewStyle;
}

/** Key/value row: label 13.5 secondary on the left, value 15 primary on the right. */
export default function DetailRow({ label, value, divider = true, strong, valueColor, style }: DetailRowProps) {
  return (
    <View style={[styles.row, divider && styles.divider, style]}>
      <Text style={styles.label} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {label}
      </Text>
      {typeof value === 'string' || typeof value === 'number' ? (
        <Text
          style={[styles.value, strong && styles.strong, valueColor ? { color: valueColor } : null]}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {value}
        </Text>
      ) : (
        <View style={styles.valueNode}>{value}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    gap: 16,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  label: {
    fontFamily: FONTS.body,
    fontSize: 13.5,
    color: COLORS.textSecondary,
    flexShrink: 0,
    maxWidth: '45%',
  },
  value: {
    flex: 1,
    textAlign: 'right',
    fontFamily: FONTS.bodyMedium,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  strong: {
    fontFamily: FONTS.headingMedium,
    fontSize: 17,
  },
  valueNode: {
    flex: 1,
    alignItems: 'flex-end',
  },
});
