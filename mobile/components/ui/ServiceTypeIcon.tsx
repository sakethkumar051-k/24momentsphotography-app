import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import type { StyleProp, TextStyle } from 'react-native';
import { COLORS } from '../../constants';
import type { ServiceType } from '../../types';

/** Ionicons glyphs — semantic match for each photography service. Ivory by default (gold is for actions only). */
const GLYPHS: Record<
  ServiceType,
  React.ComponentProps<typeof Ionicons>['name']
> = {
  birthday_pre_shoot: 'gift', birthday_shoot: 'gift', cradle_shoot: 'gift',
  wedding: 'heart',
  portrait: 'camera',
  event: 'sparkles',
  corporate: 'briefcase',
  maternity: 'flower',
  newborn: 'gift',
  other: 'aperture',
};

type Props = {
  type: ServiceType;
  size?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
};

export default function ServiceTypeIcon({
  type,
  size = 24,
  color = COLORS.textPrimary,
  style,
}: Props) {
  return (
    <Ionicons name={GLYPHS[type]} size={size} color={color} style={style} />
  );
}
