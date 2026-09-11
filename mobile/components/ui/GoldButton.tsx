import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Text,
  StyleSheet,
  ViewStyle,
  Pressable,
  View,
  Animated,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS, TAP_MIN, TYPE } from '../../constants';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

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
  size = 'lg',
}: GoldButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.96,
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

  const minHeight = size === 'md' ? TAP_MIN : 58;

  return (
    <AnimatedPressable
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
      <LinearGradient
        colors={['#E8C97A', '#C9A84C', '#A88830']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Top highlight */}
      <View style={styles.highlight} pointerEvents="none" />

      {loading ? (
        <ActivityIndicator color={COLORS.bg} size="small" />
      ) : (
        <View style={styles.content}>
          {icon && (
            <Ionicons
              name={icon}
              size={size === 'md' ? 18 : 20}
              color={COLORS.bg}
            />
          )}
          <Text
            style={[
              styles.text,
              { fontSize: size === 'md' ? TYPE.body : TYPE.button },
            ]}
            numberOfLines={2}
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
  btn: {
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#C9A84C',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 18,
      },
      android: { elevation: 8 },
      default: {},
    }),
  },
  highlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  text: {
    color: '#1A120B',
    fontFamily: FONTS.headingMedium,
    letterSpacing: 0.3,
    textAlign: 'center',
    flexShrink: 1,
  },
  disabled: {
    opacity: 0.4,
  },
});
