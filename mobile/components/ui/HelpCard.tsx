import React from 'react';
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, TAP_MIN, TYPE } from '../../constants';
import { useStudioContact } from '../../hooks/useStudioContact';
import { log } from '../../lib/log';

/** Digits only — `tel:` and `wa.me` both choke on spaces and dashes. */
function digits(value: string): string {
  return value.replace(/[^\d+]/g, '');
}

/** wa.me needs the full international number; studio numbers are Indian. */
function waNumber(value: string): string {
  const d = value.replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
}

/**
 * Open a call / WhatsApp link without a `canOpenURL` gate: on iOS that check
 * fails for any scheme not declared in LSApplicationQueriesSchemes, which
 * would wrongly tell customers they cannot reach us. We just try, and fall
 * back to showing the number so they can dial it themselves.
 */
async function open(url: string, fallbackTitle: string, fallbackMessage: string) {
  try {
    await Linking.openURL(url);
  } catch (err) {
    log.warn('help link failed', err);
    Alert.alert(fallbackTitle, fallbackMessage);
  }
}

interface HelpCardProps {
  /** Prefilled into the WhatsApp message so we know what they were looking at. */
  context?: string;
  style?: ViewStyle;
  /** Compact single-row variant for detail screens. */
  compact?: boolean;
}

/**
 * The escape hatch. Any customer who cannot work out what to do next must be
 * one tap away from a human, so this sits at the bottom of every customer
 * screen rather than being buried in a help menu.
 */
export default function HelpCard({ context, style, compact }: HelpCardProps) {
  const studio = useStudioContact();
  const phone = digits(studio.phone);
  const whatsapp = digits(studio.whatsapp || studio.phone);

  if (!phone && !whatsapp) return null;

  const callStudio = () =>
    open(
      `tel:${phone}`,
      'Call the studio',
      `Please call us on ${studio.phone}.`,
    );

  const messageStudio = () => {
    const text = context
      ? `Hello ${studio.name}, I need help with ${context}.`
      : `Hello ${studio.name}, I need help.`;
    // wa.me is a universal https link: it opens WhatsApp when installed and
    // the WhatsApp website otherwise, so it never needs a scheme query.
    open(
      `https://wa.me/${waNumber(whatsapp)}?text=${encodeURIComponent(text)}`,
      'Message the studio',
      `Please message us on WhatsApp at ${studio.whatsapp || studio.phone}.`,
    );
  };

  if (compact) {
    return (
      <View style={[styles.compactRow, style]}>
        {!!phone && (
          <CompactButton icon="call" label="Call us" onPress={callStudio} />
        )}
        {!!whatsapp && (
          <CompactButton
            icon="logo-whatsapp"
            label="WhatsApp"
            onPress={messageStudio}
          />
        )}
      </View>
    );
  }

  return (
    <View style={[styles.card, style]}>
      <View style={styles.head}>
        <View style={styles.iconTile}>
          <Ionicons name="chatbubbles-outline" size={20} color={COLORS.textPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>Need help?</Text>
          <Text style={styles.hours} maxFontSizeMultiplier={MAX_FONT_SCALE}>{studio.hours}</Text>
        </View>
      </View>
      <Text style={styles.body} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        Talk to a real person. We will explain anything you are unsure about.
      </Text>

      <View style={styles.row}>
        {!!phone && (
          <Pressable
            onPress={callStudio}
            style={({ pressed }) => [
              styles.actionBtn,
              styles.primaryBtn,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Call the studio on ${studio.phone}`}
          >
            <Ionicons name="call" size={18} color={COLORS.textPrimary} />
            <Text
              style={styles.primaryBtnText}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
            >
              Call us
            </Text>
          </Pressable>
        )}
        {!!whatsapp && (
          <Pressable
            onPress={messageStudio}
            style={({ pressed }) => [
              styles.actionBtn,
              styles.secondaryBtn,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Message the studio on WhatsApp"
          >
            <Ionicons name="logo-whatsapp" size={18} color={COLORS.success} />
            <Text
              style={styles.secondaryBtnText}
              numberOfLines={1}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
            >
              WhatsApp
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function CompactButton({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.compactBtn, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={18} color={icon === 'logo-whatsapp' ? COLORS.success : COLORS.textPrimary} />
      <Text
        style={styles.compactBtnText}
        numberOfLines={1}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgCard,
    padding: 18,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.section,
    color: COLORS.textPrimary,
  },
  body: {
    marginTop: 12,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  hours: {
    marginTop: 2,
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    color: COLORS.textSecondary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    marginTop: 16,
  },
  actionBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: TAP_MIN,
    paddingHorizontal: 10,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgElevated,
  },
  primaryBtn: {},
  primaryBtnText: {
    flexShrink: 1,
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.body,
    color: COLORS.textPrimary,
  },
  secondaryBtn: {},
  secondaryBtnText: {
    flexShrink: 1,
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.body,
    color: COLORS.textPrimary,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  compactBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: TAP_MIN,
    paddingHorizontal: 10,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bgElevated,
  },
  compactBtnText: {
    flexShrink: 1,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  pressed: {
    opacity: 0.75,
  },
});
