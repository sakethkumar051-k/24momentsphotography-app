import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  TouchableOpacity,
  Alert,
  TextInput,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StaggerFadeIn } from '../../components/auth/AuthEntrance';
import { doc, updateDoc, serverTimestamp, collection, query, where, getCountFromServer } from 'firebase/firestore';
import { sendPasswordResetEmail } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';

import { auth, db } from '../../lib/firebase';
import { signOutAndClearPush } from '../../lib/session';
import { nameError, normalizeIndianMobile, phoneError } from '../../lib/validators';
import { useAuth } from '../../hooks/useAuth';
import { Card, GoldButton, OutlineButton } from '../../components/ui';
import { COLORS, FONTS, ASYNC_STORAGE_KEYS } from '../../constants';
import { log } from '@/lib/log';

export default function ProfileScreen() {
  const router = useRouter();
  const { user, userDoc } = useAuth();

  // Edit State
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(userDoc?.name || '');
  const [phone, setPhone] = useState(userDoc?.phone || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing) return;
    setName(userDoc?.name || '');
    setPhone(userDoc?.phone || '');
  }, [editing, userDoc?.name, userDoc?.phone]);

  // Fetch Booking Count using the safe non-ordered query parameter
  const { data: totalBookings = 0 } = useQuery({
    queryKey: ['customer-booking-count', userDoc?.uid],
    queryFn: async () => {
      if (!userDoc?.uid) return 0;
      const q = query(collection(db, 'bookings'), where('customerId', '==', userDoc.uid));
      const snap = await getCountFromServer(q);
      return snap.data().count;
    },
    enabled: !!userDoc?.uid,
  });

  const getInitials = () => {
    if (!userDoc?.name) return 'U';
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
      Alert.alert('Email Sent', 'Instructions to reset your password have been securely dispatched to your inbox.');
    } catch {
      Alert.alert('Error', 'We could not send a password reset protocol at this time.');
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
            await AsyncStorage.removeItem(ASYNC_STORAGE_KEYS.notifications);
            await AsyncStorage.clear();
            await signOutAndClearPush();
            router.replace('/(auth)/login');
          } catch (e) {
            log.info('Error logging out', e);
          }
        },
      },
    ]);
  };

  // Account deletion is required by Apple App Store guideline 5.1.1(v) for
  // any app that creates user accounts. We mark the user inactive (so the
  // studio can preserve booking records for legal/accounting), then delete
  // the auth identity so the user can never sign back in.
  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete account',
      'This permanently deactivates your account. Your past bookings stay with the studio for their records, but you will no longer have access to them. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: async () => {
            const user = auth.currentUser;
            if (!user || !userDoc) {
              Alert.alert('Error', 'You must be signed in.');
              return;
            }
            try {
              // 1. Mark Firestore profile as inactive + record deletion timestamp
              await updateDoc(doc(db, 'users', user.uid), {
                isActive: false,
                deletedAt: serverTimestamp(),
                fcmToken: null,
              });
              // 2. Delete auth identity (this signs the user out)
              await user.delete();
              await AsyncStorage.clear();
              router.replace('/(auth)/login');
            } catch (err: any) {
              if (err?.code === 'auth/requires-recent-login') {
                Alert.alert(
                  'Re-authentication required',
                  'For your security, please sign out, sign in again, then try deleting your account.',
                );
              } else {
                Alert.alert(
                  'Could not delete account',
                  err?.message ?? 'Please try again or contact support.',
                );
              }
            }
          },
        },
      ],
    );
  };

  const handleNotificationsPress = () => {
    Alert.alert(
      'Notifications',
      'We send you a message when your price is ready, when a payment is due, and when your photos are ready. You can turn these on or off in your phone settings.',
      [
        { text: 'Close', style: 'cancel' },
        {
          text: 'Open phone settings',
          onPress: () => {
            Linking.openSettings().catch(() =>
              Alert.alert(
                'Could not open settings',
                'Please open your phone Settings app and find 24 Moments.',
              ),
            );
          },
        },
      ],
    );
  };

  const openURL = (url: string) => {
    Linking.openURL(url).catch(() =>
      Alert.alert(
        'Could not open',
        'Please try again from your browser, or contact the studio.',
      ),
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StaggerFadeIn duration={320} offsetY={10} style={{ flex: 1 }}>
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header Profile Canvas */}
        <View style={styles.headerSection}>
          <View style={styles.avatarWrapper}>
            <View style={styles.avatarInner}>
              <Text style={styles.avatarInitials}>{getInitials()}</Text>
            </View>
          </View>
          <Text style={styles.nameLabel}>{userDoc?.name}</Text>
          <View style={styles.roleBadgeWrapper}>
            <Text style={styles.roleBadgeText}>Customer</Text>
          </View>
        </View>

        {/* Stats Row */}
        <View style={styles.statsContainer}>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{totalBookings}</Text>
            <Text style={styles.statLabel}>Total Bookings</Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="star" size={24} color={COLORS.accent} style={{ marginBottom: 4 }} />
            <Text style={styles.statLabel}>Member</Text>
          </View>
        </View>

        {/* Personal Info Box */}
        <Card style={styles.infoCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.sectionTitle}>Personal Info</Text>
            {!editing && (
              <TouchableOpacity 
                style={styles.editBtnOutline} 
                activeOpacity={0.7}
                onPress={() => setEditing(true)}
              >
                <Text style={styles.editBtnLabel}>Edit</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Name Field */}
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

          {/* Email Field - Not editable */}
          <View style={styles.infoRow}>
            <View style={styles.infoIconWrapper}>
              <Ionicons name="mail" size={16} color={COLORS.accent} />
            </View>
            <View style={styles.infoContent}>
              <Text style={styles.infoValueSub}>Email</Text>
              <Text style={[styles.infoValueData, { color: '#8A8A9A' }]}>{userDoc?.email}</Text>
            </View>
          </View>

          {/* Phone Field */}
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
                  onChangeText={setPhone}
                  placeholderTextColor="#4A4A5A"
                  keyboardType="phone-pad"
                  returnKeyType="done"
                  maxLength={15}
                  editable={!saving}
                />
              ) : (
                <Text style={styles.infoValueData}>{userDoc?.phone || 'Add phone number'}</Text>
              )}
            </View>
          </View>

          {/* Editor Bounds */}
          {editing && (
            <View style={styles.actionPanelRow}>
              <GoldButton
                title="Save Changes"
                onPress={handleSave}
                loading={saving}
                style={{ flex: 1 }}
              />
              <TouchableOpacity 
                style={styles.cancelEditorBtn} 
                onPress={() => {
                  setEditing(false);
                  setName(userDoc?.name || '');
                  setPhone(userDoc?.phone || '');
                }}
              >
                <Text style={styles.cancelEditorLabel}>Cancel</Text>
              </TouchableOpacity>
            </View>
          )}
        </Card>

        {/* Account Module Array */}
        <Card style={styles.actionEngineCard}>
          <Text style={styles.sectionTitle}>Account</Text>
          
          <TouchableOpacity 
            style={styles.listModuleRow} 
            activeOpacity={0.7} 
            onPress={handlePasswordReset}
          >
            <Text style={styles.listModuleLabel}>Change Password</Text>
            <Ionicons name="chevron-forward" size={18} color="#8A8A9A" />
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.listModuleRow} 
            activeOpacity={0.7} 
            onPress={handleNotificationsPress}
          >
            <Text style={styles.listModuleLabel}>Notification Preferences</Text>
            <Ionicons name="chevron-forward" size={18} color="#8A8A9A" />
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.listModuleRow} 
            activeOpacity={0.7} 
            onPress={() => openURL('https://24moments.in/privacy')}
          >
            <Text style={styles.listModuleLabel}>Privacy Policy</Text>
            <Ionicons name="chevron-forward" size={18} color="#8A8A9A" />
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.listModuleRow} 
            activeOpacity={0.7} 
            onPress={() => openURL('https://24moments.in/terms')}
          >
            <Text style={styles.listModuleLabel}>Terms of Service</Text>
            <Ionicons name="chevron-forward" size={18} color="#8A8A9A" />
          </TouchableOpacity>

          <View style={[styles.listModuleRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.listModuleLabel}>App Version</Text>
            <Text style={styles.versionLabel}>1.0.0</Text>
          </View>
        </Card>

        {/* Ejection Protocol Button */}
        <OutlineButton
          title="Sign Out"
          onPress={handleLogout}
          icon="log-out-outline"
          style={styles.logoutButtonEngine}
          textStyle={{ color: '#EF4444' }}
          iconColor="#EF4444"
        />

        {/* Delete account — Apple App Store 5.1.1(v) requirement */}
        <TouchableOpacity
          onPress={handleDeleteAccount}
          style={styles.deleteAccountRow}
          accessibilityRole="button"
          accessibilityLabel="Delete account permanently"
        >
          <Text style={styles.deleteAccountText}>Delete my account</Text>
        </TouchableOpacity>

      </ScrollView>
      </StaggerFadeIn>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scrollContent: {
    paddingBottom: 100,
  },
  headerSection: {
    backgroundColor: '#12121A',
    paddingBottom: 24,
    paddingTop: Platform.OS === 'android' ? 40 : 20,
    alignItems: 'center',
    marginBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A3A',
  },
  avatarWrapper: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.accentBg,
    borderColor: COLORS.accent,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  avatarInner: {
    alignItems: 'center',
    justifyContent: 'center',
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
    textAlign: 'center',
    marginBottom: 10,
  },
  roleBadgeWrapper: {
    backgroundColor: '#1A1A26',
    borderWidth: 1,
    borderColor: COLORS.accent,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 20,
  },
  roleBadgeText: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  statsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 20,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#1A1A26',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 88,
  },
  statNumber: {
    fontSize: 32,
    fontFamily: FONTS.heading,
    color: COLORS.accent,
    marginBottom: 2,
  },
  statLabel: {
    fontSize: 12,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
  },
  infoCard: {
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 20,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: FONTS.headingMedium,
    color: COLORS.textPrimary,
  },
  editBtnOutline: {
    borderWidth: 1,
    borderColor: COLORS.accent,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  editBtnLabel: {
    fontSize: 12,
    fontFamily: FONTS.headingMedium,
    color: COLORS.accent,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A3A',
  },
  infoIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#1A1A26',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  infoContent: {
    flex: 1,
  },
  infoValueSub: {
    fontSize: 11,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
    marginBottom: 2,
  },
  infoValueData: {
    fontSize: 16,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  textInput: {
    fontSize: 16,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.accent,
    paddingVertical: 4,
    paddingHorizontal: 0,
  },
  actionPanelRow: {
    marginTop: 24,
    flexDirection: 'column',
    gap: 16,
  },
  cancelEditorBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  cancelEditorLabel: {
    fontSize: 14,
    fontFamily: FONTS.headingMedium,
    color: '#8A8A9A',
  },
  actionEngineCard: {
    marginHorizontal: 20,
    marginBottom: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 8,
  },
  listModuleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A3A',
  },
  listModuleLabel: {
    fontSize: 15,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textPrimary,
  },
  versionLabel: {
    fontSize: 15,
    fontFamily: FONTS.body,
    color: '#8A8A9A',
  },
  logoutButtonEngine: {
    marginHorizontal: 20,
    borderColor: '#EF4444',
    backgroundColor: 'transparent',
  },
  deleteAccountRow: {
    marginHorizontal: 20,
    marginTop: 18,
    paddingVertical: 12,
    alignItems: 'center',
  },
  deleteAccountText: {
    fontSize: 12.5,
    color: '#8A8A9A',
    textDecorationLine: 'underline',
    fontFamily: FONTS.body,
  },
});
