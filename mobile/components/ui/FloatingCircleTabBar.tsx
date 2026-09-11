import React, { useContext, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  Text,
  LayoutChangeEvent,
  Platform,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomTabBarHeightCallbackContext } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';

import { COLORS, FONTS, MAX_FONT_SCALE } from '../../constants';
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
}

/**
 * Liquid-glass tab bar matching the design pass:
 *   - Inactive items show icon only (icons in textDim)
 *   - Active item promotes into a small inset gold pill with the label
 *     under the icon. The selected state is unmissable; everything else
 *     fades back so the bar feels lighter.
 */
function TabItem({
  name,
  label,
  isFocused,
  onPress,
  unreadCount = 0,
  showBadge = false,
}: TabItemProps) {
  const pillScale = useRef(new Animated.Value(isFocused ? 1 : 0.96)).current;
  const labelOpacity = useRef(new Animated.Value(isFocused ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(pillScale, {
      toValue: isFocused ? 1 : 0.96,
      useNativeDriver: true,
      friction: 9,
      tension: 320,
    }).start();
    Animated.timing(labelOpacity, {
      toValue: isFocused ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [isFocused, pillScale, labelOpacity]);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={isFocused ? { selected: true } : {}}
      style={({ pressed }) => [
        styles.tabItem,
        pressed && { opacity: 0.7 },
      ]}
    >
      <Animated.View
        style={[
          styles.activePill,
          isFocused ? styles.activePillOn : styles.activePillOff,
          { transform: [{ scale: pillScale }] },
        ]}
      >
        <View style={styles.iconWrap}>
          <Ionicons
            name={name}
            size={19}
            color={isFocused ? COLORS.accent : COLORS.textSecondary}
          />
          {showBadge && unreadCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </Text>
            </View>
          )}
        </View>
        {label && isFocused && (
          <Animated.Text
            style={[styles.tabLabel, { opacity: labelOpacity }]}
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            adjustsFontSizeToFit
          >
            {label}
          </Animated.Text>
        )}
      </Animated.View>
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
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10) }]}
      onLayout={onLayout}
    >
      <View style={styles.pillShadow}>
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={36}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View style={styles.pillOverlay} />
        {/* dual highlight — top hairline + bottom inset shadow */}
        <View style={styles.pillTopHighlight} />
        <View style={styles.pillBottomShadow} />
        <View style={styles.pillBorder} />
        <View style={styles.pillInner}>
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
    alignItems: 'center',
    paddingTop: 8,
    paddingHorizontal: 12,
  },
  pillShadow: {
    width: '100%',
    maxWidth: 480,
    minHeight: 60,
    borderRadius: 30,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 18 },
        shadowOpacity: 0.5,
        shadowRadius: 32,
      },
      android: { elevation: 22 },
      default: {},
    }),
  },
  pillOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor:
      Platform.OS === 'ios' ? 'rgba(14,14,16,0.55)' : 'rgba(14,14,16,0.94)',
  },
  pillTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  pillBottomShadow: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  pillBorder: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 30,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  pillInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activePill: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
  },
  activePillOn: {
    backgroundColor: 'rgba(201,168,76,0.12)',
    borderColor: 'rgba(201,168,76,0.22)',
    paddingHorizontal: 14,
  },
  activePillOff: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  iconWrap: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 10,
    color: COLORS.accent,
    letterSpacing: 0.3,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: '#EF4444',
    borderRadius: 10,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: 'rgba(14,14,16,0.9)',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontFamily: FONTS.bodySemiBold,
  },
});
