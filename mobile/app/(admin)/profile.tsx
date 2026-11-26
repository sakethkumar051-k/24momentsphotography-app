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
import { COLORS, FONTS, LEGAL_URLS, MAX_FONT_SCALE, RADIUS } from '../../constants';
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
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScreenHeader title="Profile" onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerSection}>
          <View style={styles.avatarWrapper}>
            <Text style={styles.avatarInitials} maxFontSizeMultiplier={1.2}>{getInitials()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.nameLabel} numberOfLines={1} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {userDoc?.name || 'Admin'}
            </Text>
            <Text style={styles.roleText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Studio owner</Text>
          </View>
        </View>

        <Text style={styles.groupTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Account</Text>
        <View style={styles.card}>
          <View style={styles.row} accessible accessibilityLabel={`Name: ${userDoc?.name || 'not set'}`}>
            <Text style={styles.rowKey} maxFontSizeMultiplier={MAX_FONT_SCALE}>Name</Text>
            <Text style={styles.rowVal} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>{userDoc?.name || '—'}</Text>
          </View>
          <View style={[styles.row, styles.rowDivider]} accessible accessibilityLabel={`Email: ${userDoc?.email || 'not set'}`}>
            <Text style={styles.rowKey} maxFontSizeMultiplier={MAX_FONT_SCALE}>Email</Text>
            <Text style={styles.rowVal} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>{userDoc?.email || '—'}</Text>
          </View>
        </View>

        <Text style={styles.groupTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>About</Text>
        <View style={styles.card}>
          <TouchableOpacity style={styles.row} onPress={() => openURL(LEGAL_URLS.privacy)} accessibilityRole="link" accessibilityLabel="Privacy policy" activeOpacity={0.7}>
            <Text style={styles.linkLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Privacy policy</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.row, styles.rowDivider]} onPress={() => openURL(LEGAL_URLS.terms)} accessibilityRole="link" accessibilityLabel="Terms of service" activeOpacity={0.7}>
            <Text style={styles.linkLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Terms of service</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
          </TouchableOpacity>
          <View style={[styles.row, styles.rowDivider]} accessible accessibilityLabel={`App version ${appVersion}`}>
            <Text style={styles.linkLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>App version</Text>
            <Text style={styles.rowVal} maxFontSizeMultiplier={MAX_FONT_SCALE}>{appVersion}</Text>
          </View>
        </View>

        <OutlineButton
          title="Sign out"
          onPress={handleLogout}
          icon="log-out-outline"
          style={styles.logout}
          textStyle={{ color: COLORS.error }}
          iconColor={COLORS.error}
        />

        <TouchableOpacity
          onPress={() => openURL(LEGAL_URLS.deleteAccount)}
          style={styles.deleteRow}
          accessibilityRole="button"
          accessibilityLabel="Delete account permanently"
        >
          <Text style={styles.deleteText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Delete my account</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { paddingHorizontal: 20, paddingBottom: 110 },
  headerSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingTop: Platform.OS === 'android' ? 8 : 4,
    paddingBottom: 4,
  },
  avatarWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 22,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
  },
  nameLabel: {
    fontSize: 22,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  roleText: {
    marginTop: 2,
    fontSize: 15,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  groupTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
    marginTop: 28,
    marginBottom: 10,
  },
  card: {
    backgroundColor: COLORS.bgCard,
    borderRadius: RADIUS.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 56,
    paddingVertical: 14,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  rowKey: {
    fontSize: 13.5,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  rowVal: {
    flex: 1,
    textAlign: 'right',
    fontSize: 15,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  linkLabel: {
    fontSize: 16,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.textPrimary,
  },
  deleteRow: { alignItems: 'center', justifyContent: 'center', paddingVertical: 16, marginTop: 8, minHeight: 48 },
  deleteText: { fontSize: 14, fontFamily: FONTS.bodyMedium, color: COLORS.textSecondary, textDecorationLine: 'underline' },
  logout: {
    marginTop: 28,
  },
});
