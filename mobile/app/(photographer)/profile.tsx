import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  TextInput,
  Linking,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { fetchCrewHistory } from '../../lib/crew-history';
import { StaggerFadeIn } from '../../components/auth/AuthEntrance';
import { doc, updateDoc, serverTimestamp, collection, query, where, getCountFromServer } from 'firebase/firestore';
import { sendPasswordResetEmail } from 'firebase/auth';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';

import { auth, db } from '../../lib/firebase';
import { signOutAndClearPush } from '../../lib/session';
import { nameError, normalizeIndianMobile, phoneError } from '../../lib/validators';
import { useAuth } from '../../hooks/useAuth';
import { GoldButton, OutlineButton } from '../../components/ui';
import SectionTitle from '../../components/ui/SectionTitle';
import { COLORS, FONTS, MAX_FONT_SCALE, LEGAL_URLS } from '../../constants';
import { log } from '@/lib/log';
import { crewRoleLabel, formatCrewRating } from '../../lib/crew-profile';

export default function PhotographerProfileScreen() {
  const router = useRouter();
  const { user, userDoc } = useAuth();

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(userDoc?.name || '');
  const [phone, setPhone] = useState(userDoc?.phone || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing) return;
    setName(userDoc?.name || '');
    setPhone(userDoc?.phone || '');
  }, [editing, userDoc?.name, userDoc?.phone]);

  const { data: history, isError: historyError, refetch: refreshHistory } = useQuery({
    queryKey: ['crew-history', userDoc?.uid, userDoc?.role, userDoc?.capabilities?.join(',')],
    queryFn: () => fetchCrewHistory(userDoc!.uid, userDoc!.role, userDoc!.capabilities),
    enabled: !!userDoc?.uid,
  });
  useFocusEffect(useCallback(() => { if (userDoc?.uid) void refreshHistory(); }, [userDoc?.uid, refreshHistory]));
  const totalJobs = historyError || !history ? '—' : history.length;

  const { data: certsCount, isError: certificatesError } = useQuery({
    queryKey: ['photographer-certs-count', userDoc?.uid],
    queryFn: async () => {
      if (!userDoc?.uid) return 0;
      const q = query(
        collection(db, 'certificates'), 
        where('photographerId', '==', userDoc.uid)
      );
      const snap = await getCountFromServer(q);
      return snap.data().count;
    },
    enabled: !!userDoc?.uid,
  });

  const getInitials = () => {
    if (!userDoc?.name) return 'P';
    return userDoc.name
      .split(' ')
      .map(w => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const handleSave = async () => {
    if (!user) return;
    const nErr = nameError(name);
    const pErr = phoneError(phone);
    if (nErr || pErr) {
      Alert.alert('Check your details', nErr || pErr || '');
      return;
    }
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        name: name.trim(),
        phone: normalizeIndianMobile(phone),
        updatedAt: serverTimestamp(),
      });
      setEditing(false);
      Alert.alert('Success', 'Profile updated successfully.');
    } catch {
      Alert.alert('Error', 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!userDoc?.email) return;
    try {
      await sendPasswordResetEmail(auth, userDoc.email);
      Alert.alert('Email Sent', 'Check your inbox for a link to reset your password.');
    } catch {
      Alert.alert('Error', 'Could not send the reset email. Please try again.');
    }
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
      Alert.alert(
        'Could not open',
        'Please try again from your browser, or contact the studio.',
      ),
    );
  };

  const handleDeleteAccount = () => {
    openURL(LEGAL_URLS.deleteAccount);
  };

  const appVersion = Constants.expoConfig?.version ?? '—';

  const avgRating = formatCrewRating((userDoc as any)?.rating);

  const cancelEdit = () => {
    setEditing(false);
    setName(userDoc?.name || '');
    setPhone(userDoc?.phone || '');
  };

  const openNotificationSettings = () =>
    Linking.openSettings().catch(() =>
      Alert.alert(
        'Could not open settings',
        'Please open your phone Settings app and find 24 Moments.',
      ),
    );

  const certsValue = certificatesError || certsCount === undefined ? '—' : certsCount;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StaggerFadeIn duration={320} offsetY={10} style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.screenTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>Profile</Text>

        <View style={styles.identity}>
          <View style={styles.avatar}>
            <Text style={styles.avatarInitials} maxFontSizeMultiplier={MAX_FONT_SCALE}>{getInitials()}</Text>
          </View>
          <View style={styles.identityText}>
            <Text style={styles.nameLabel} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{userDoc?.name}</Text>
            <View style={styles.roleChip}>
              <Text style={styles.roleChipText} maxFontSizeMultiplier={MAX_FONT_SCALE}>{crewRoleLabel(userDoc?.role)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.statsCard}>
          <View style={styles.stat}>
            <Text style={styles.statNumber} maxFontSizeMultiplier={MAX_FONT_SCALE}>{totalJobs}</Text>
            <Text style={styles.statLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Completed</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <View style={styles.statValueRow}>
              <Text style={styles.statNumber} maxFontSizeMultiplier={MAX_FONT_SCALE}>{avgRating}</Text>
              {avgRating !== '—' ? <Ionicons name="star" size={15} color={COLORS.accent} style={{ marginLeft: 4 }} /> : null}
            </View>
            <Text style={styles.statLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Avg rating</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.stat}>
            <Text style={styles.statNumber} maxFontSizeMultiplier={MAX_FONT_SCALE}>{certsValue}</Text>
            <Text style={styles.statLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Certificates</Text>
          </View>
        </View>

        <SectionTitle
          title="Personal info"
          actionLabel={editing ? undefined : 'Edit'}
          onAction={editing ? undefined : () => setEditing(true)}
          style={styles.sectionTitle}
        />
        <View style={styles.group}>
          {editing ? (
            <View style={styles.editForm}>
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Name</Text>
              <TextInput
                accessibilityLabel="Name"
                style={styles.textInput}
                value={name}
                onChangeText={setName}
                placeholder="Your name"
                placeholderTextColor={COLORS.textTertiary}
                autoCorrect={false}
                autoCapitalize="words"
                returnKeyType="done"
                editable={!saving}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
              />
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Phone</Text>
              <TextInput
                accessibilityLabel="Phone"
                style={styles.textInput}
                value={phone}
                onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit mobile number"
                placeholderTextColor={COLORS.textTertiary}
                keyboardType="phone-pad"
                returnKeyType="done"
                maxLength={10}
                editable={!saving}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
              />
              <Text style={styles.fieldHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>Email can’t be changed here: {userDoc?.email}</Text>
              <View style={styles.editActions}>
                <OutlineButton title="Cancel" onPress={cancelEdit} disabled={saving} style={{ flex: 1 }} />
                <GoldButton title="Save changes" onPress={handleSave} loading={saving} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <>
              <SettingsRow icon="person-outline" title={userDoc?.name || 'Add your name'} subtitle="Name" first />
              <SettingsRow icon="mail-outline" title={userDoc?.email || '—'} subtitle="Email" />
              <SettingsRow icon="call-outline" title={userDoc?.phone || 'Add phone number'} subtitle="Phone" />
            </>
          )}
        </View>

        <SectionTitle title="Account" style={styles.sectionTitle} />
        <View style={styles.group}>
          <SettingsRow
            first
            icon="ribbon-outline"
            title="Certificates"
            subtitle={certsValue === '—' ? 'Awarded by the studio' : `${certsValue} awarded by the studio`}
            onPress={() => router.push('/(photographer)/certificates')}
          />
          <SettingsRow
            icon="key-outline"
            title="Change password"
            subtitle="We’ll email you a reset link"
            onPress={handlePasswordReset}
          />
          <SettingsRow
            icon="notifications-outline"
            title="Notification preferences"
            subtitle="Opens your phone settings"
            onPress={openNotificationSettings}
          />
        </View>

        <SectionTitle title="About" style={styles.sectionTitle} />
        <View style={styles.group}>
          <SettingsRow first icon="shield-checkmark-outline" title="Privacy policy" onPress={() => openURL(LEGAL_URLS.privacy)} />
          <SettingsRow icon="document-text-outline" title="Terms of service" onPress={() => openURL(LEGAL_URLS.terms)} />
          <SettingsRow icon="information-circle-outline" title="App version" value={appVersion} />
        </View>

        <OutlineButton
          title="Sign out"
          onPress={handleLogout}
          icon="log-out-outline"
          style={styles.logoutButton}
          textStyle={{ color: COLORS.error }}
          iconColor={COLORS.error}
        />

        <TouchableOpacity
          onPress={handleDeleteAccount}
          style={styles.deleteRow}
          accessibilityRole="button"
          accessibilityLabel="Delete account permanently"
        >
          <Text style={styles.deleteText} maxFontSizeMultiplier={MAX_FONT_SCALE}>Delete my account</Text>
        </TouchableOpacity>
      </ScrollView>
      </StaggerFadeIn>
    </SafeAreaView>
  );
}

function SettingsRow({
  icon,
  title,
  subtitle,
  value,
  onPress,
  first,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  first?: boolean;
}) {
  const body = (
    <>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={20} color={COLORS.textPrimary} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{title}</Text>
        {subtitle ? <Text style={styles.rowSubtitle} numberOfLines={2} maxFontSizeMultiplier={MAX_FONT_SCALE}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue} maxFontSizeMultiplier={MAX_FONT_SCALE}>{value}</Text> : null}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} /> : null}
    </>
  );
  const rowStyle = [styles.row, !first && styles.rowDivider];
  if (!onPress) {
    return (
      <View style={rowStyle} accessible accessibilityLabel={[subtitle, title, value].filter(Boolean).join(', ')}>
        {body}
      </View>
    );
  }
  return (
    <TouchableOpacity
      style={rowStyle}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
    >
      {body}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scrollContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 120 },
  screenTitle: {
    fontSize: 30,
    fontFamily: FONTS.heading,
    letterSpacing: -0.6,
    color: COLORS.textPrimary,
    marginBottom: 20,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 20 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.bgElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitials: { fontSize: 24, fontFamily: FONTS.heading, color: COLORS.textPrimary },
  identityText: { flex: 1, alignItems: 'flex-start' },
  nameLabel: { fontSize: 21, fontFamily: FONTS.heading, letterSpacing: -0.3, color: COLORS.textPrimary },
  roleChip: {
    marginTop: 6,
    backgroundColor: COLORS.bgElevated,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  roleChipText: { fontSize: 12.5, fontFamily: FONTS.bodySemiBold, color: COLORS.textSecondary },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingVertical: 16,
    marginBottom: 28,
  },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 6 },
  statValueRow: { flexDirection: 'row', alignItems: 'center' },
  statNumber: { fontSize: 22, fontFamily: FONTS.heading, color: COLORS.textPrimary },
  statLabel: { marginTop: 2, fontSize: 13, fontFamily: FONTS.body, color: COLORS.textSecondary, textAlign: 'center' },
  statDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: COLORS.border },
  sectionTitle: { marginBottom: 10 },
  group: {
    backgroundColor: COLORS.bgCard,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    marginBottom: 28,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 64,
    paddingVertical: 12,
  },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.border },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 16, fontFamily: FONTS.bodySemiBold, color: COLORS.textPrimary },
  rowSubtitle: { marginTop: 2, fontSize: 14, fontFamily: FONTS.body, color: COLORS.textSecondary },
  rowValue: { fontSize: 15, fontFamily: FONTS.body, color: COLORS.textSecondary },
  editForm: { paddingVertical: 16 },
  fieldLabel: { fontSize: 14, fontFamily: FONTS.bodySemiBold, color: COLORS.textSecondary, marginBottom: 8, marginTop: 4 },
  textInput: {
    minHeight: 52,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    fontFamily: FONTS.body,
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  fieldHint: { fontSize: 13.5, lineHeight: 19, fontFamily: FONTS.body, color: COLORS.textTertiary },
  editActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  logoutButton: { marginTop: 0 },
  deleteRow: { alignItems: 'center', justifyContent: 'center', paddingVertical: 12, marginTop: 8, minHeight: 48 },
  deleteText: { fontSize: 14, fontFamily: FONTS.bodyMedium, color: COLORS.textSecondary, textDecorationLine: 'underline' },
});
