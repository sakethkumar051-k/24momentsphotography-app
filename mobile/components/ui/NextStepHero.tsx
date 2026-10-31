import React from 'react';
import { Text, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, RADIUS, TYPE } from '../../constants';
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

const TONE = {
  gold: {
    bg: 'rgba(201,168,76,0.10)',
    border: 'rgba(201,168,76,0.32)',
    icon: 'sparkles' as const,
    iconColor: COLORS.accent,
    eyebrow: COLORS.accent,
  },
  calm: {
    bg: COLORS.bgElevated,
    border: COLORS.borderStrong,
    icon: 'time' as const,
    iconColor: COLORS.textSecondary,
    eyebrow: COLORS.textSecondary,
  },
  success: {
    bg: 'rgba(16,185,129,0.09)',
    border: 'rgba(16,185,129,0.30)',
    icon: 'checkmark-circle' as const,
    iconColor: '#10B981',
    eyebrow: '#10B981',
  },
  danger: {
    bg: 'rgba(201,90,79,0.09)',
    border: 'rgba(201,90,79,0.35)',
    icon: 'alert-circle' as const,
    iconColor: '#C95A4F',
    eyebrow: '#C95A4F',
  },
};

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
      <View style={styles.iconWrap}>
        <Ionicons name={t.icon} size={18} color={t.iconColor} />
      </View>

      <View style={styles.content}>
        {!!eyebrow && (
          <Text style={[styles.eyebrow, { color: t.eyebrow }]}>{eyebrow}</Text>
        )}
        <Text style={styles.title}>{title}</Text>
        {!!amount && <Text style={styles.amount}>{amount}</Text>}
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
    borderWidth: 1,
    padding: 18,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    marginBottom: 12,
  },
  content: {},
  eyebrow: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.label,
    letterSpacing: 1.2,
    marginBottom: 7,
  },
  title: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.title,
    lineHeight: 29,
    color: COLORS.textPrimary,
  },
  amount: {
    fontFamily: FONTS.headingMedium,
    fontSize: 28,
    lineHeight: 36,
    color: COLORS.accent,
    marginTop: 9,
    fontVariant: ['tabular-nums'],
  },
  body: {
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 23,
    color: COLORS.textPrimary,
    opacity: 0.78,
    marginTop: 9,
  },
  cta: {
    marginTop: 18,
  },
  secondary: {
    marginTop: 16,
    textAlign: 'center',
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.bodySm,
    color: COLORS.textSecondary,
    textDecorationLine: 'underline',
    paddingVertical: 8,
  },
});
