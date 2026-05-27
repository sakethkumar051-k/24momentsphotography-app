import React from 'react';
import {
  View,
  StyleSheet,
  Platform,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { BlurView } from 'expo-blur';

/**
 * Apple-style "liquid glass" surface.
 *
 * On iOS we stack an expo-blur BlurView, a tinted overlay, a subtle highlight
 * gradient at the top, and a hairline border to mimic the iOS 18 material
 * language. On Android we fall back to a translucent colour surface with a
 * harder border since BlurView performance and quality vary.
 */

type Variant = 'default' | 'card' | 'pill' | 'modal' | 'toolbar' | 'accent';

interface GlassViewProps {
  intensity?: number;
  tint?: 'light' | 'dark' | 'default';
  variant?: Variant;
  style?: StyleProp<ViewStyle>;
  borderless?: boolean;
  children?: React.ReactNode;
}

export default function GlassView({
  intensity = 55,
  tint: _tint = 'dark',
  variant = 'default',
  style,
  borderless = false,
  children,
}: GlassViewProps) {
  // Variant → tint + border tuning
  const tinted = (() => {
    switch (variant) {
      case 'accent':
        return {
          bg: 'rgba(201,168,76,0.08)',
          border: 'rgba(201,168,76,0.32)',
        };
      case 'modal':
        return { bg: 'rgba(14,14,20,0.66)', border: 'rgba(255,255,255,0.07)' };
      case 'toolbar':
        return { bg: 'rgba(10,10,15,0.7)', border: 'rgba(255,255,255,0.06)' };
      case 'pill':
        return { bg: 'rgba(22,22,32,0.75)', border: 'rgba(255,255,255,0.06)' };
      case 'card':
        return { bg: 'rgba(18,18,26,0.55)', border: 'rgba(255,255,255,0.06)' };
      default:
        return { bg: 'rgba(18,18,26,0.45)', border: 'rgba(255,255,255,0.06)' };
    }
  })();

  if (Platform.OS === 'ios') {
    return (
      <View
        style={[
          styles.base,
          { borderWidth: borderless ? 0 : StyleSheet.hairlineWidth, borderColor: tinted.border },
          style,
        ]}
      >
        <BlurView
          intensity={intensity}
          tint="dark"
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: tinted.bg },
          ]}
        />
        {/* Top highlight — the "specular" edge that sells the glass */}
        <View style={styles.topHighlight} pointerEvents="none" />
        <View style={styles.content}>{children}</View>
      </View>
    );
  }

  // Android / Web fallback — richer solid backdrop, still layered
  return (
    <View
      style={[
        styles.base,
        {
          backgroundColor: tinted.bg.replace(/[\d.]+\)$/, '0.92)'),
          borderWidth: borderless ? 0 : 1,
          borderColor: tinted.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
  },
  topHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  content: {
    flex: 0,
  },
});
