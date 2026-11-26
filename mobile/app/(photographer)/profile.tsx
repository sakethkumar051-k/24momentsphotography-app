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
import { Card, GoldButton, OutlineButton } from '../../components/ui';
import { COLORS, FONTS, ASYNC_STORAGE_KEYS, LEGAL_URLS } from '../../constants';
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

  return (
    <SafeAreaView style={styles.container}>
      <StaggerFadeIn duration={320} offsetY={10} style={{ flex: 1 }}>
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerSection}>
          <View style={styles.avatarWrapper}>
            <View style={styles.avatarInner}>
              <Text style={styles.avatarInitials}>{getInitials()}</Text>
            </View>
          </View>
          <Text style={styles.nameLabel}>{userDoc?.name}</Text>
          <View style={styles.roleBadgeWrapper}>
            <Text style={styles.roleBadgeText}>{crewRoleLabel(userDoc?.role)}</Text>
          </View>
        </View>

        <View style={styles.statsContainer}>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{totalJobs}</Text>
            <Text style={styles.statLabel}>Completed</Text>
          </View>
          <View style={styles.statCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
              <Text style={styles.statNumber}>{avgRating}</Text>
              {avgRating !== '—' ? <Ionicons name="star" size={16} color={COLORS.accent} style={{ marginLeft: 4 }} /> : null}
            </View>
            <Text style={styles.statLabel}>Avg Rating</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{certificatesError || certsCount === undefined ? '—' : certsCount}</Text>
            <Text style={styles.statLabel}>Certs</Text>
          </View>
        </View>

        <Card style={styles.infoCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.sectionTitle}>Personal Info</Text>
            {!editing && (
              <TouchableOpacity style={styles.editBtnOutline} onPress={() => setEditing(true)}>
                <Text style={styles.editBtnLabel}>Edit</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.infoRow}>
            <View style={styles.infoIconWrapper}>
              <Ionicons name="person" size={16} color={COLORS.accent} />
            </View>
            <View style={styles.infoContent}>
              <Text style={styles.infoValueSub}>Name</Text>
              {editing ? (
                <TextInput
                  style={styles.textInput}
                  value={name}
                  onChangeText={setName}
                  placeholderTextColor="#4A4A5A"
                  autoCorrect={false}
                  autoCapitalize="words"
                  returnKeyType="done"
                  editable={!saving}
                />
              ) : (
                <Text style={styles.infoValueData}>{userDoc?.name}</Text>
              )}
            </View>
          </View>

          <View style={styles.infoRow}>
            <View style={styles.infoIconWrapper}>
              <Ionicons name="mail" size={16} color={COLORS.accent} />
            </View>
            <View style={styles.infoContent}>
              <Text style={styles.infoValueSub}>Email</Text>
              <Text style={[styles.infoValueData, { color: '#8A8A9A' }]}>{userDoc?.email}</Text>
            </View>
          </View>

          <View style={[styles.infoRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
            <View style={styles.infoIconWrapper}>
              <Ionicons name="call" size={16} color={COLORS.accent} />
            </View>
            <View style={styles.infoContent}>
              <Text style={styles.infoValueSub}>Phone</Text>
              {editing ? (
                <TextInput
                  style={styles.textInput}
                  value={phone}
                  onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))}
                  placeholderTextColor="#4A4A5A"
                  keyboardType="phone-pad"
                  returnKeyType="done"
                  maxLength={10}
                  editable={!saving}
                />
              ) : (
                <Text style={styles.infoValueData}>{userDoc?.phone || 'Add phone number'}</Text>
              )}
            </View>
          </View>

          {editing && (
            <View style={styles.actionPanelRow}>
              <GoldButton title="Save Changes" onPress={handleSave} loading={saving} style={{ flex: 1 }} />
              <TouchableOpacity 
                style={styles.cancelEditorBtn} 
                onPress={() => { setEditing(false); setName(userDoc?.name || ''); setPhone(userDoc?.phone || ''); }}
              >
                <Text style={styles.cancelEditorLabel}>Cancel</Text>
              </TouchableOpacity>
            </View>
          )}
        </Card>

        <Card style={styles.actionEngineCard}>
          <Text style={styles.sectionTitle}>Account</Text>
          
          <TouchableOpacity style={styles.listModuleRow} onPress={() => router.push('/(photographer)/certificates')} accessibilityRole="button">
            <Text style={styles.listModuleLabel}>Certificates</Text>
            <Ionicons name="chevron-forward" size={18} color="#8A8A9A" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.listModuleRow} onPress={handlePasswordReset}>
            <Text style={styles.listModuleLabel}>Change Password</Text>
            <Ionicons name="chevron-forward" size={18} color="#8A8A9A" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.listModuleRow}
            onPress={() =>
              Linking.openSettings().catch(() =>
                Alert.alert(
                  'Could not open settings',
                  'Please open your phone Settings app and find 24 Moments.',
                ),
              )
            }
          >
            <Text style={styles.listModuleLabel}>Notification Preferences</Text>
            <Ionicons name="chevron-forward" size={18} color="#8A8A9A" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.listModuleRow} onPress={() => openURL(LEGAL_URLS.privacy)}>
            <Text style={styles.listModuleLabel}>Privacy Policy</Text>
            <Ionicons name="chevron-forward" size={18} color="#8A8A9A" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.listModuleRow} onPress={() => openURL(LEGAL_URLS.terms)}>
            <Text style={styles.listModuleLabel}>Terms of Service</Text>
            <Ionicons name="chevron-forward" size={18} color="#8A8A9A" />
          </TouchableOpacity>

          <View style={[styles.listModuleRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.listModuleLabel}>App Version</Text>
            <Text style={styles.versionLabel}>{appVersion}</Text>
          </View>
        </Card>

        <OutlineButton
          title="Sign Out"
          onPress={handleLogout}
          icon="log-out-outline"
          style={styles.logoutButtonEngine}
          textStyle={{ color: '#EF4444' }}
          iconColor="#EF4444"
        />

        <TouchableOpacity
          onPress={handleDeleteAccount}
          style={styles.deleteRow}
          accessibilityRole="button"
          accessibilityLabel="Delete account permanently"
        >
          <Text style={styles.deleteText}>Delete my account</Text>
        </TouchableOpacity>
      </ScrollView>
      </StaggerFadeIn>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scrollContent: { paddingBottom: 110 },
  headerSection: { backgroundColor: '#12121A', paddingBottom: 24, paddingTop: 20, alignItems: 'center', marginBottom: 20, borderBottomWidth: 1, borderBottomColor: '#2A2A3A' },
  avatarWrapper: { width: 80, height: 80, borderRadius: 40, backgroundColor: COLORS.accentBg, borderColor: COLORS.accent, borderWidth: 2, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  avatarInner: { alignItems: 'center', justifyContent: 'center' },
  avatarInitials: { fontSize: 28, fontFamily: FONTS.heading, color: COLORS.accent },
  nameLabel: { fontSize: 22, fontFamily: FONTS.heading, color: COLORS.textPrimary, textAlign: 'center', marginBottom: 10 },
  roleBadgeWrapper: { backgroundColor: 'rgba(201,168,76,0.12)', borderWidth: 1, borderColor: COLORS.accent, paddingHorizontal: 16, paddingVertical: 4, borderRadius: 20 },
  roleBadgeText: { fontSize: 12, fontFamily: FONTS.bodyMedium, color: COLORS.accent },
  statsContainer: { flexDirection: 'row', paddingHorizontal: 20, justifyContent: 'space-between', gap: 8, marginBottom: 20 },
  statCard: { flex: 1, backgroundColor: '#1A1A26', borderRadius: 16, padding: 12, alignItems: 'center', justifyContent: 'center', minHeight: 88 },
  statNumber: { fontSize: 24, fontFamily: FONTS.heading, color: COLORS.accent, marginBottom: 2 },
  statLabel: { fontSize: 11, fontFamily: FONTS.body, color: '#8A8A9A' },
  infoCard: { marginHorizontal: 20, marginBottom: 20, padding: 20 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  sectionTitle: { fontSize: 18, fontFamily: FONTS.headingMedium, color: COLORS.textPrimary },
  editBtnOutline: { borderWidth: 1, borderColor: COLORS.accent, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 6 },
  editBtnLabel: { fontSize: 12, fontFamily: FONTS.headingMedium, color: COLORS.accent },
  infoRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#2A2A3A' },
  infoIconWrapper: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#1A1A26', justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  infoContent: { flex: 1 },
  infoValueSub: { fontSize: 11, fontFamily: FONTS.body, color: '#8A8A9A', marginBottom: 2 },
  infoValueData: { fontSize: 16, fontFamily: FONTS.bodyMedium, color: COLORS.textPrimary },
  textInput: { fontSize: 16, fontFamily: FONTS.bodyMedium, color: COLORS.textPrimary, borderBottomWidth: 1, borderBottomColor: COLORS.accent, paddingVertical: 4, paddingHorizontal: 0 },
  actionPanelRow: { marginTop: 24, flexDirection: 'column', gap: 16 },
  cancelEditorBtn: { alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  cancelEditorLabel: { fontSize: 14, fontFamily: FONTS.headingMedium, color: '#8A8A9A' },
  actionEngineCard: { marginHorizontal: 20, marginBottom: 24, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  listModuleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#2A2A3A' },
  listModuleLabel: { fontSize: 15, fontFamily: FONTS.bodyMedium, color: COLORS.textPrimary },
  versionLabel: { fontSize: 15, fontFamily: FONTS.body, color: '#8A8A9A' },
  deleteRow: { alignItems: 'center', paddingVertical: 16, marginTop: 8, minHeight: 44 },
  deleteText: { fontSize: 13, fontFamily: FONTS.bodyMedium, color: '#8A8A9A', textDecorationLine: 'underline' },
  logoutButtonEngine: { marginHorizontal: 20, borderColor: '#EF4444', backgroundColor: 'transparent' },
});
