import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, TYPE } from '../constants';

interface Props {
  onRetry: () => void;
  retrying?: boolean;
}

export default function OfflineScreen({ onRetry, retrying }: Props) {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.inner}>
        <View style={styles.iconWrap}>
          <Ionicons name="cloud-offline-outline" size={44} color={COLORS.accent} />
        </View>
        <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          No Internet Connection
        </Text>
        <Text style={styles.body} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          Team24Moments needs a connection to load your bookings and
          shoot schedule. Check Wi-Fi or cellular data, then try again.
        </Text>
        <Pressable
          onPress={onRetry}
          disabled={retrying}
          style={({ pressed }) => [
            styles.retry,
            pressed && { opacity: 0.85 },
            retrying && { opacity: 0.5 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Try connecting again"
        >
          <Text style={styles.retryText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {retrying ? 'Checking…' : 'Try again'}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  inner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  iconWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: COLORS.accentBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
  },
  title: {
    fontFamily: FONTS.heading,
    fontSize: TYPE.title,
    color: COLORS.textPrimary,
    textAlign: 'center',
    marginBottom: 12,
  },
  body: {
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 28,
    maxWidth: 340,
  },
  retry: {
    minHeight: 52,
    minWidth: 180,
    paddingHorizontal: 28,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.button,
    color: COLORS.bg,
  },
});
