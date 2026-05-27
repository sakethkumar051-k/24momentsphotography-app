import React from 'react';
import {
  Image,
  StyleSheet,
  useWindowDimensions,
  type ImageStyle,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';

/** Official Team 24 Moments Photography mark — use on dark backgrounds only. */
export const BRAND_LOGO_ASSET = require('../../assets/brand-logo.png');

export type BrandLogoVariant = 'splash' | 'auth' | 'header';

type Props = {
  variant: BrandLogoVariant;
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
};

const HEADER_ASPECT = 46 / 118;

/**
 * Sizes tuned for dark UI: splash (~34% screen width), auth (~50% max 216),
 * header (~46% width capped at 200 — larger mark for the home top bar).
 */
export default function BrandLogo({ variant, style, imageStyle }: Props) {
  const { width: winW } = useWindowDimensions();
  let w: number;
  let h: number;
  switch (variant) {
    case 'splash':
      w = Math.min(winW * 0.34, 260);
      h = w * 1.12;
      break;
    case 'auth':
      w = Math.min(winW * 0.5, 216);
      h = w * 1.12;
      break;
    case 'header':
      w = Math.min(winW * 0.46, 200);
      h = w * HEADER_ASPECT;
      break;
    default:
      w = 180;
      h = 200;
  }

  return (
    <View style={style}>
      <Image
        source={BRAND_LOGO_ASSET}
        accessibilityRole="image"
        accessibilityLabel="Team 24 Moments Photography"
        style={[styles.image, { width: w, height: h }, imageStyle]}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    alignSelf: 'center',
  },
});
