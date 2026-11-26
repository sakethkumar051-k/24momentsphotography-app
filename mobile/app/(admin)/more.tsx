import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS, FONTS, MAX_FONT_SCALE, RADIUS } from '../../constants';

type MenuItem = {
  label: string;
  href: string;
  icon: keyof typeof Ionicons.glyphMap;
  subtitle: string;
};

const GROUPS: Array<{ title: string; items: MenuItem[] }> = [
  {
    title: 'Run the studio',
    items: [
      {
        label: 'Schedule',
        href: '/(admin)/schedule',
        icon: 'calendar-outline',
        subtitle: 'Next 7 days',
      },
      {
        label: 'Assign work',
        href: '/(admin)/assign-work',
        icon: 'create-outline',
        subtitle: 'Create a work assignment',
      },
      {
        label: 'Crew',
        href: '/(admin)/crew',
        icon: 'people-outline',
        subtitle: 'Photographers and team',
      },
    ],
  },
  {
    title: 'Money and gear',
    items: [
      {
        label: 'Finance',
        href: '/(admin)/finance',
        icon: 'stats-chart-outline',
        subtitle: 'Collections, balances and dues',
      },
      {
        label: 'Storage and gear',
        href: '/(admin)/storage',
        icon: 'hardware-chip-outline',
        subtitle: 'Disks and assets',
      },
    ],
  },
  {
    title: 'Account',
    items: [
      {
        label: 'Profile',
        href: '/(admin)/profile',
        icon: 'person-outline',
        subtitle: 'Account and sign out',
      },
    ],
  },
];

export default function AdminMoreScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.headerTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            More
          </Text>
          <Text style={styles.headerSubtitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Studio tools
          </Text>
        </View>

        {GROUPS.map((group) => (
          <View key={group.title} style={styles.group}>
            <Text style={styles.groupTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {group.title}
            </Text>
            <View style={styles.card}>
              {group.items.map((item, i) => (
                <TouchableOpacity
                  key={item.href}
                  style={[styles.row, i > 0 && styles.rowDivider]}
                  onPress={() => router.push(item.href as any)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  accessibilityHint={item.subtitle}
                >
                  <View style={styles.iconWrap}>
                    <Ionicons name={item.icon} size={20} color={COLORS.textPrimary} />
                  </View>
                  <View style={styles.rowBody}>
                    <Text style={styles.rowLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {item.label}
                    </Text>
                    <Text style={styles.rowSub} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {item.subtitle}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingHorizontal: 20, paddingBottom: 120 },
  header: {
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerTitle: {
    fontSize: 30,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.6,
  },
  headerSubtitle: {
    marginTop: 4,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  group: { marginTop: 24 },
  groupTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 14,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1 },
  rowLabel: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  rowSub: {
    marginTop: 2,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
});
