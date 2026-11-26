import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Text,
  StyleSheet,
  ViewStyle,
  TextStyle,
  Pressable,
  View,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../../constants';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface OutlineButtonProps {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  icon?: keyof typeof Ionicons.glyphMap;
  textStyle?: TextStyle;
  iconColor?: string;
}

export default function OutlineButton({
  title,
  onPress,
  loading,
  disabled,
  style,
  icon,
  textStyle,
  iconColor,
}: OutlineButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.97,
      useNativeDriver: true,
      friction: 8,
      tension: 400,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      friction: 8,
      tension: 400,
    }).start();
  };

  const handlePress = () => {
    if (loading || disabled) return;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch (e) {}
    onPress();
  };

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
        styles.button,
        { transform: [{ scale }] },
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={iconColor ?? COLORS.accent} size="small" />
      ) : (
        <View style={styles.content}>
          {icon && (
            <Ionicons
              name={icon}
              size={20}
              color={iconColor ?? COLORS.accent}
              style={styles.icon}
            />
          )}
          <Text
            style={[styles.text, textStyle]}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          >
            {title}
          </Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  // Secondary action: a quiet tonal button that sits beside the gold one.
  button: {
    backgroundColor: COLORS.bgElevated,
    borderColor: 'rgba(255,255,255,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: RADIUS.md,
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    maxWidth: '100%',
  },
  icon: {
    marginRight: 2,
  },
  text: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 0,
    flexShrink: 1,
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
});
