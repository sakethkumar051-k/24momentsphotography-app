import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Text,
  StyleSheet,
  ViewStyle,
  Pressable,
  View,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, TAP_MIN, TYPE } from '../../constants';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
/** Near-black text on gold: highest contrast without pure black. */
const DARK_TEXT = '#17130A';

interface GoldButtonProps {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  icon?: keyof typeof Ionicons.glyphMap;
  size?: 'md' | 'lg';
}

export default function GoldButton({
  title,
  onPress,
  loading,
  disabled,
  style,
  icon,
  size = 'md',
}: GoldButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.98,
      useNativeDriver: true,
      friction: 8,
      tension: 400,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      friction: 6,
      tension: 300,
    }).start();
  };

  const handlePress = () => {
    if (loading || disabled) return;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } catch {
      /* ignore */
    }
    onPress();
  };

  const minHeight = size === 'lg' ? 56 : TAP_MIN;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled || loading}
      style={[
        styles.btn,
        { minHeight, transform: [{ scale }] },
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      <View style={[styles.fill, { minHeight }]}>
        {loading ? (
          <ActivityIndicator color={DARK_TEXT} size="small" />
        ) : (
          <View style={styles.content}>
            {icon && <Ionicons name={icon} size={19} color={DARK_TEXT} />}
            <Text
              style={[styles.text, { fontSize: size === 'lg' ? TYPE.button : TYPE.body }]}
              maxFontSizeMultiplier={MAX_FONT_SCALE}
            >
              {title}
            </Text>
          </View>
        )}
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  // Flat solid gold: the modern, confident primary action. No gradient,
  // highlight band or coloured glow.
  btn: {
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    backgroundColor: COLORS.accent,
  },
  fill: {
    width: '100%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    maxWidth: '100%',
  },
  text: {
    color: DARK_TEXT,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 0,
    textAlign: 'center',
    flexShrink: 1,
  },
  disabled: {
    opacity: 0.4,
  },
});
