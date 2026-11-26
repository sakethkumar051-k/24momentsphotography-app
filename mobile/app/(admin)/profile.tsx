import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  Alert,
  ScrollView,
  Linking,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { signOutAndClearPush } from '../../lib/session';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';

import { useAuth } from '../../hooks/useAuth';
import { OutlineButton, ScreenHeader } from '../../components/ui';
import { COLORS, FONTS, LEGAL_URLS } from '../../constants';
import { log } from '@/lib/log';

export default function AdminProfileScreen() {
  const router = useRouter();
  const { userDoc } = useAuth();

  const getInitials = () => {
    if (!userDoc?.name) return 'A';
    return userDoc.name
      .split(' ')
      .map((w) => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await signOutAndClearPush();
            router.replace('/(auth)/login');
          } catch (e) {
            log.info('Error logging out', e);
            Alert.alert('Could not sign out', 'Check your connection and try again.');
          }
        },
      },
    ]);
  };

  const openURL = (url: string) => {
    Linking.openURL(url).catch(() =>
      Alert.alert('Could not open', 'Please try again from your browser.'),
    );
  };

  const appVersion = Constants.expoConfig?.version ?? '—';

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Profile" onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerSection}>
          <View style={styles.avatarWrapper}>
            <Text style={styles.avatarInitials}>{getInitials()}</Text>
          </View>
          <Text style={styles.nameLabel}>{userDoc?.name || 'Admin'}</Text>
          <View style={styles.roleBadge}>
            <Text style={styles.roleBadgeText}>Studio owner</Text>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.infoRow}>
            <View style={styles.iconWrap}>
              <Ionicons name="person" size={16} color={COLORS.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.infoLabel}>Name</Text>
              <Text style={styles.infoValue}>{userDoc?.name || '—'}</Text>
            </View>
          </View>
          <View style={[styles.infoRow, { borderBottomWidth: 0 }]}>
            <View style={styles.iconWrap}>
              <Ionicons name="mail" size={16} color={COLORS.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.infoLabel}>Email</Text>
              <Text style={[styles.infoValue, { color: COLORS.textSecondary }]}>
                {userDoc?.email || '—'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <TouchableOpacity style={styles.linkRow} onPress={() => openURL(LEGAL_URLS.privacy)} accessibilityRole="button">
            <Text style={styles.infoValue}>Privacy Policy</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.linkRow} onPress={() => openURL(LEGAL_URLS.terms)} accessibilityRole="button">
            <Text style={styles.infoValue}>Terms of Service</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
          </TouchableOpacity>
          <View style={[styles.linkRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.infoValue}>App Version</Text>
            <Text style={[styles.infoValue, { color: COLORS.textSecondary }]}>{appVersion}</Text>
          </View>
        </View>

        <OutlineButton
          title="Sign Out"
          onPress={handleLogout}
          icon="log-out-outline"
          style={styles.logout}
          textStyle={{ color: '#EF4444' }}
          iconColor="#EF4444"
        />

        <TouchableOpacity
          onPress={() => openURL(LEGAL_URLS.deleteAccount)}
          style={styles.deleteRow}
          accessibilityRole="button"
          accessibilityLabel="Delete account permanently"
        >
          <Text style={styles.deleteText}>Delete my account</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingBottom: 110 },
  headerSection: {
    alignItems: 'center',
    paddingTop: Platform.OS === 'android' ? 8 : 4,
    paddingBottom: 24,
  },
  avatarWrapper: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.accentBg,
    borderColor: COLORS.accent,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  avatarInitials: {
    fontSize: 28,
    fontFamily: FONTS.heading,
    color: COLORS.accent,
  },
  nameLabel: {
    fontSize: 22,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  roleBadge: {
    backgroundColor: COLORS.accentBg,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 20,
  },
  roleBadgeText: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  card: {
    marginHorizontal: 20,
    marginBottom: 24,
    backgroundColor: COLORS.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  infoLabel: {
    fontSize: 11,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 16,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    minHeight: 48,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  deleteRow: { alignItems: 'center', paddingVertical: 16, marginTop: 8, minHeight: 44 },
  deleteText: { fontSize: 13, fontFamily: FONTS.bodyMedium, color: COLORS.textSecondary, textDecorationLine: 'underline' },
  logout: {
    marginHorizontal: 20,
    borderColor: '#EF4444',
    backgroundColor: 'transparent',
  },
});
