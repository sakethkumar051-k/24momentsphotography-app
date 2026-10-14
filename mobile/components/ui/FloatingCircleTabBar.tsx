import React, { useContext, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  Text,
  LayoutChangeEvent,
  Platform,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomTabBarHeightCallbackContext } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';

import { COLORS, FONTS, MAX_FONT_SCALE, TYPE } from '../../constants';
import { useNotifications } from '../../hooks/useNotifications';

function safeTabHaptic() {
  if (Platform.OS === 'web') return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

type IonName = React.ComponentProps<typeof Ionicons>['name'];

interface TabItemProps {
  name: IonName;
  label?: string;
  isFocused: boolean;
  onPress: () => void;
  unreadCount?: number;
  showBadge?: boolean;
  compact?: boolean;
}

function TabItem({
  name,
  label,
  isFocused,
  onPress,
  unreadCount = 0,
  showBadge = false,
  compact = false,
}: TabItemProps) {
  const lift = useRef(new Animated.Value(isFocused ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(lift, {
      toValue: isFocused ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [isFocused, lift]);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={isFocused ? { selected: true } : {}}
      style={({ pressed }) => [styles.tabItem, compact && styles.tabItemCompact, pressed && { opacity: 0.7 }]}
    >
      <View style={styles.iconWrap}>
        <Ionicons
          name={name}
          size={20}
          color={isFocused ? COLORS.textPrimary : COLORS.textSecondary}
        />
        {showBadge && unreadCount > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {unreadCount > 99 ? '99+' : unreadCount}
            </Text>
          </View>
        )}
      </View>
      {!!label && (
        <Text
          style={[styles.tabLabel, compact && styles.tabLabelCompact, isFocused && styles.tabLabelOn]}
          numberOfLines={2}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {label}
        </Text>
      )}
      <Animated.View
        style={[
          styles.activeMark,
          {
            opacity: lift,
            transform: [
              {
                scaleX: lift.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.4, 1],
                }),
              },
            ],
          },
        ]}
      />
    </Pressable>
  );
}

export type GetTabIcon = (routeName: string, focused: boolean) => IonName;
export type GetTabLabel = (routeName: string) => string | undefined;

type Props = {
  state: any;
  descriptors: any;
  navigation: any;
  hiddenRouteNames: Set<string> | string[];
  getIcon: GetTabIcon;
  getLabel?: GetTabLabel;
};

export default function FloatingCircleTabBar({
  state,
  descriptors,
  navigation,
  hiddenRouteNames,
  getIcon,
  getLabel,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const compact = width < 380;
  const { unreadCount } = useNotifications();
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const hidden =
    hiddenRouteNames instanceof Set
      ? hiddenRouteNames
      : new Set(hiddenRouteNames);

  const onLayout = (e: LayoutChangeEvent) => {
    onHeightChange?.(e.nativeEvent.layout.height);
  };

  const visibleRoutes = state.routes.filter(
    (r: { name: string }) => !hidden.has(r.name),
  );

  return (
    <View
      style={[styles.wrap, compact && styles.wrapCompact, { paddingBottom: Math.max(insets.bottom - 2, 4) }]}
      onLayout={onLayout}
    >
      <View style={[styles.bar, compact && styles.barCompact]}>
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={40}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View style={styles.barFill} />
        <View style={styles.barHairline} />
        <View style={styles.barInner}>
          {state.routes.map(
            (route: { key: string; name: string }, index: number) => {
              if (hidden.has(route.name) || route.name.includes('[')) return null;
              const { options } = descriptors[route.key] ?? {};
              const isFocused = state.index === index;
              const iconName = getIcon(route.name, isFocused);
              const label = getLabel?.(route.name);

              const onPress = () => {
                safeTabHaptic();
                const event = navigation.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!isFocused && !event.defaultPrevented) {
                  navigation.navigate(route.name);
                }
              };

              void options;
              void visibleRoutes;

              return (
                <TabItem
                  key={route.key}
                  name={iconName}
                  label={label}
                  isFocused={isFocused}
                  onPress={onPress}
                  showBadge={route.name === 'notifications'}
                  unreadCount={
                    route.name === 'notifications' ? unreadCount : 0
                  }
                  compact={compact}
                />
              );
            },
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: 'transparent',
    paddingTop: 6,
    paddingHorizontal: 10,
  },
  wrapCompact: { paddingHorizontal: 4 },
  bar: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    minHeight: 64,
    borderRadius: 22,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.35,
        shadowRadius: 18,
      },
      android: { elevation: 16 },
      default: {},
    }),
  },
  barCompact: { minHeight: 58, borderRadius: 17 },
  barFill: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor:
      Platform.OS === 'ios' ? 'rgba(12,12,13,0.72)' : 'rgba(12,12,13,0.96)',
  },
  barHairline: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  barInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  tabItem: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingTop: 4,
  },
  tabItemCompact: { minHeight: 46, gap: 1, paddingTop: 2 },
  iconWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.caption,
    textAlign: 'center',
    color: COLORS.textSecondary,
    letterSpacing: 0.1,
  },
  tabLabelCompact: { fontSize: 10, letterSpacing: 0 },
  tabLabelOn: {
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  activeMark: {
    width: 16,
    height: 2,
    borderRadius: 1,
    backgroundColor: COLORS.accent,
    marginTop: 3,
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -9,
    backgroundColor: COLORS.error,
    borderRadius: 9,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: 'rgba(12,12,13,0.95)',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontFamily: FONTS.bodySemiBold,
  },
});
