import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { COLORS, FONTS } from '../../constants';

const MENU: Array<{
  label: string;
  href: string;
  icon: keyof typeof Ionicons.glyphMap;
  subtitle: string;
}> = [
  {
    label: 'Schedule',
    href: '/(admin)/schedule',
    icon: 'calendar-outline',
    subtitle: 'Next 7 days',
  },
  {
    label: 'Finance',
    href: '/(admin)/finance',
    icon: 'stats-chart-outline',
    subtitle: 'Collections, balances and dues',
  },
  {
    label: 'Crew',
    href: '/(admin)/crew',
    icon: 'people-outline',
    subtitle: 'Photographers & team',
  },
  {
    label: 'Storage & Gear',
    href: '/(admin)/storage',
    icon: 'hardware-chip-outline',
    subtitle: 'Disks and assets',
  },
  {
    label: 'Assign work',
    href: '/(admin)/assign-work',
    icon: 'create-outline',
    subtitle: 'Create a work assignment',
  },
  {
    label: 'Profile',
    href: '/(admin)/profile',
    icon: 'person-outline',
    subtitle: 'Account & sign out',
  },
];

export default function AdminMoreScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>More</Text>
        <Text style={styles.headerSubtitle}>Studio tools</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {MENU.map((item) => (
          <TouchableOpacity
            key={item.href}
            style={styles.row}
            onPress={() => router.push(item.href as any)}
            activeOpacity={0.85}
          >
            <View style={styles.iconWrap}>
              <Ionicons name={item.icon} size={20} color={COLORS.accent} />
            </View>
            <View style={styles.rowBody}>
              <Text style={styles.rowLabel}>{item.label}</Text>
              <Text style={styles.rowSub}>{item.subtitle}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 40 : 20,
    paddingBottom: 16,
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
  },
  headerSubtitle: {
    marginTop: 4,
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  scroll: { paddingHorizontal: 16, paddingBottom: 110 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    gap: 12,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.accentBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1 },
  rowLabel: {
    fontSize: 16,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  rowSub: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
});
