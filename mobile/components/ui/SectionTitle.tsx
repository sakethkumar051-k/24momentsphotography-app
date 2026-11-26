import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import { COLORS, FONTS, MAX_FONT_SCALE } from '../../constants';

interface SectionTitleProps {
  title: string;
  /** Optional one-line helper under the title. */
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: ViewStyle;
}

/** Sentence-case section heading (18, Outfit 600) with an optional gold link. */
export default function SectionTitle({ title, subtitle, actionLabel, onAction, style }: SectionTitleProps) {
  return (
    <View style={[styles.row, style]}>
      <View style={styles.text}>
        <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {title}
        </Text>
        {!!subtitle && (
          <Text style={styles.subtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {subtitle}
          </Text>
        )}
      </View>
      {!!actionLabel && !!onAction && (
        <TouchableOpacity
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={styles.action} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {actionLabel}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 12,
  },
  text: { flex: 1 },
  title: {
    fontFamily: FONTS.headingMedium,
    fontSize: 18,
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  subtitle: {
    marginTop: 3,
    fontFamily: FONTS.body,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  action: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 14.5,
    color: COLORS.accent,
  },
});
