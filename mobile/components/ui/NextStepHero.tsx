import React from 'react';
import { Text, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, TYPE } from '../../constants';
import GoldButton from './GoldButton';

export type HeroTone = 'gold' | 'calm' | 'success' | 'danger';

interface NextStepHeroProps {
  eyebrow?: string;
  title: string;
  body?: string;
  amount?: string;
  ctaLabel?: string;
  onCtaPress?: () => void;
  ctaLoading?: boolean;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
  tone?: HeroTone;
  style?: ViewStyle;
}

// One soft tint per tone; no hard borders, no glow. Gold is reserved for
// the card that asks the customer to act.
const TONE = {
  gold: {
    bg: COLORS.accentBg,
    border: 'rgba(201,168,76,0.18)',
    icon: 'arrow-forward-circle' as const,
    iconColor: COLORS.accent,
    eyebrow: COLORS.accent,
  },
  calm: {
    bg: COLORS.bgCard,
    border: COLORS.border,
    icon: 'time-outline' as const,
    iconColor: COLORS.textSecondary,
    eyebrow: COLORS.textSecondary,
  },
  success: {
    bg: 'rgba(62,157,124,0.12)',
    border: 'rgba(62,157,124,0.18)',
    icon: 'checkmark-circle' as const,
    iconColor: COLORS.success,
    eyebrow: COLORS.success,
  },
  danger: {
    bg: COLORS.errorBg,
    border: 'rgba(201,90,79,0.20)',
    icon: 'alert-circle' as const,
    iconColor: COLORS.error,
    eyebrow: COLORS.error,
  },
};

/** "STEP 1 · QUOTATION" → "Step 1 · Quotation" (no shouting eyebrows). */
function sentenceCase(text: string): string {
  if (text !== text.toUpperCase()) return text;
  return text
    .split(' · ')
    .map((part) => {
      const lower = part.toLowerCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' · ');
}

export default function NextStepHero({
  eyebrow,
  title,
  body,
  amount,
  ctaLabel,
  onCtaPress,
  ctaLoading,
  secondaryLabel,
  onSecondaryPress,
  tone = 'gold',
  style,
}: NextStepHeroProps) {
  const t = TONE[tone];

  return (
    <View
      style={[
        styles.hero,
        { backgroundColor: t.bg, borderColor: t.border },
        style,
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.iconWrap}>
          <Ionicons name={t.icon} size={20} color={t.iconColor} />
        </View>
        <Text
          style={[styles.eyebrow, { color: t.eyebrow }]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {eyebrow ? sentenceCase(eyebrow) : 'Next step'}
        </Text>
      </View>

      <View style={styles.content}>
        <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>{title}</Text>
        {!!amount && (
          <Text style={styles.amount} maxFontSizeMultiplier={MAX_FONT_SCALE}>{amount}</Text>
        )}
        {!!body && <Text style={styles.body}>{body}</Text>}

        {!!ctaLabel && (
          <GoldButton
            title={ctaLabel}
            onPress={onCtaPress ?? (() => {})}
            loading={ctaLoading}
            size="md"
            style={styles.cta}
          />
        )}

        {!!secondaryLabel && (
          <Text
            style={styles.secondary}
            onPress={onSecondaryPress}
            suppressHighlighting
            accessibilityRole="button"
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          >
            {secondaryLabel}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  content: {},
  eyebrow: {
    flex: 1,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 13.5,
  },
  title: {
    fontFamily: FONTS.heading,
    fontSize: TYPE.title,
    lineHeight: 28,
    letterSpacing: -0.3,
    color: COLORS.textPrimary,
  },
  amount: {
    fontFamily: FONTS.heading,
    fontSize: 30,
    lineHeight: 38,
    letterSpacing: -0.5,
    color: COLORS.textPrimary,
    marginTop: 8,
    fontVariant: ['tabular-nums'],
  },
  body: {
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 22,
    color: COLORS.textSecondary,
    marginTop: 8,
  },
  cta: {
    marginTop: 18,
  },
  secondary: {
    marginTop: 14,
    textAlign: 'center',
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15,
    color: COLORS.accent,
    paddingVertical: 12,
  },
});
