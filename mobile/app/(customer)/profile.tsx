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
  Modal,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import Constants from 'expo-constants';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StaggerFadeIn } from '../../components/auth/AuthEntrance';
import {
  doc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';
import { Ionicons } from '@expo/vector-icons';

import { auth, db } from '../../lib/firebase';
import { signOutAndClearPush } from '../../lib/session';
import { nameError, normalizeIndianMobile, phoneError } from '../../lib/validators';
import { useAuth } from '../../hooks/useAuth';
import { useCustomerSummary } from '../../hooks/useCustomerSummary';
import { GoldButton } from '../../components/ui';
import {
  COLORS,
  FONTS,
  ASYNC_STORAGE_KEYS,
  LEGAL_URLS,
  TAP_MIN,
  TYPE,
  formatDate,
} from '../../constants';
import { log } from '@/lib/log';

export default function ProfileScreen() {
  const router = useRouter();
  const { user, userDoc } = useAuth();
  const { data } = useCustomerSummary();

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(userDoc?.name || '');
  const [phone, setPhone] = useState(userDoc?.phone || '');
  const [saving, setSaving] = useState(false);
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const wedding = data?.activeWedding?.wedding ?? data?.weddings[0]?.wedding ?? null;

  useEffect(() => {
    if (editing) return;
    setName(userDoc?.name || '');
    setPhone(userDoc?.phone || '');
  }, [editing, userDoc?.name, userDoc?.phone]);

  const getInitials = () => {
    if (!userDoc?.name) return 'U';
    return userDoc.name
      .split(' ')
      .map((w) => w[0])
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
      Alert.alert('Saved', 'Your details were updated.');
    } catch {
      Alert.alert('Could not save', 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!userDoc?.email) return;
    try {
      await sendPasswordResetEmail(auth, userDoc.email);
      Alert.alert(
        'Email sent',
        'A password reset link is on its way. Check inbox and spam.',
      );
    } catch {
      Alert.alert('Could not send', 'Please try again in a moment.');
    }
  };

  const handleLogout = () => {
    Alert.alert('Sign out', 'Sign out of this phone?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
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

  const openWebDeletion = () => {
    Linking.openURL(LEGAL_URLS.deleteAccount).catch(() =>
      Alert.alert('Could not open account deletion', 'Please try again, or open the studio privacy page in your browser.'),
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete your account?',
      'This permanently deletes your login and profile. You will no longer see your bookings, weddings, photos or messages in the app. Payment records the studio must keep by law stay with the studio. This cannot be undone.',
      [
        { text: 'Keep my account', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () => {
            setDeletePassword('');
            setDeleteConfirm('');
            setDeleteError(null);
            setDeleteVisible(true);
          },
        },
      ],
    );
  };

  const closeDelete = () => {
    if (deleting) return;
    setDeleteVisible(false);
    setDeletePassword('');
    setDeleteConfirm('');
    setDeleteError(null);
  };

  const confirmDeleteAccount = async () => {
    if (deleting) return;
    const current = auth.currentUser;
    const email = current?.email || userDoc?.email;
    if (!current || !email) {
      setDeleteError('Please sign in again, then try deleting your account.');
      return;
    }
    if (deleteConfirm.trim().toUpperCase() !== 'DELETE') {
      setDeleteError('Type DELETE to confirm.');
      return;
    }
    if (!deletePassword) {
      setDeleteError('Enter your password to confirm it is you.');
      return;
    }
    const baseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
    if (!baseUrl) {
      setDeleteError('Account deletion is not available right now. Use the website option below.');
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      // The server only accepts a sign-in from the last few minutes.
      try {
        await reauthenticateWithCredential(
          current,
          EmailAuthProvider.credential(email, deletePassword),
        );
      } catch (err) {
        const code = (err as { code?: string })?.code ?? '';
        setDeleteError(
          /wrong-password|invalid-credential|invalid-login/.test(code)
            ? 'That password is not right. Try again, or reset it from this page.'
            : /too-many-requests/.test(code)
              ? 'Too many attempts. Please wait a few minutes and try again.'
              : 'Could not confirm your password. Check your connection and try again.',
        );
        return;
      }
      const token = await current.getIdToken(true);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      if (/ngrok/i.test(baseUrl)) headers['ngrok-skip-browser-warning'] = '1';
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/account/delete`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ confirmation: 'DELETE' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setDeleteError(
          typeof data?.error === 'string' && data.error
            ? data.error
            : 'Deletion did not finish. Please try again, or use the website option below.',
        );
        return;
      }
      setDeleteVisible(false);
      try {
        await signOut(auth);
      } catch (e) {
        log.info('sign out after deletion', e);
      }
      router.replace('/(auth)/login');
      Alert.alert('Account deleted', 'Your account has been deleted.');
    } catch (e) {
      log.warn('account deletion failed', e);
      setDeleteError('Could not reach the studio. Check your internet connection and try again.');
    } finally {
      setDeleting(false);
    }
  };

  const handleNotificationsPress = () => {
    Alert.alert(
      'Notifications',
      'We message you when a price is ready, a payment is due, or photos are ready. Turn these on or off in phone settings.',
      [
        { text: 'Close', style: 'cancel' },
        {
          text: 'Open phone settings',
          onPress: () => {
            Linking.openSettings().catch(() =>
              Alert.alert(
                'Could not open settings',
                'Open Settings on your phone and find 24 Moments.',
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
        'Try again from your browser, or contact the studio.',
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
          <View style={styles.identity}>
            <View style={styles.avatar}>
              <Text style={styles.avatarInitials}>{getInitials()}</Text>
            </View>
            <Text style={styles.name}>{userDoc?.name || 'Your profile'}</Text>
            <Text style={styles.identityMeta} numberOfLines={2}>
              {userDoc?.phone || 'Add phone'}
            </Text>
            <Text style={styles.identityEmail} numberOfLines={1}>
              {userDoc?.email}
            </Text>
          </View>

          {wedding ? (
            <TouchableOpacity
              style={styles.weddingCard}
              activeOpacity={0.88}
              onPress={() =>
                router.push(`/(customer)/wedding/${wedding.id}` as never)
              }
              accessibilityRole="button"
              accessibilityLabel={`Open wedding of ${wedding.brideName} and ${wedding.groomName}`}
            >
              <Text style={styles.weddingKicker}>THIS WEDDING</Text>
              <Text style={styles.weddingCouple}>
                {wedding.brideName}{' '}
                <Text style={styles.amp}>&</Text> {wedding.groomName}
              </Text>
              <Text style={styles.weddingMeta}>
                {wedding.weddingDate?.toDate?.()
                  ? formatDate(wedding.weddingDate.toDate())
                  : 'Date not fixed'}
                {wedding.primaryLocation
                  ? `  ·  ${wedding.primaryLocation}`
                  : ''}
              </Text>
              <Text style={styles.weddingHint}>
                Bride and groom families share this login. Open the wedding to
                switch between both sides.
              </Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>Your details</Text>
              {!editing ? (
                <TouchableOpacity
                  onPress={() => setEditing(true)}
                  style={styles.editHit}
                  accessibilityRole="button"
                  accessibilityLabel="Edit name and phone"
                >
                  <Text style={styles.editLabel}>Edit</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <DetailRow
              label="Name"
              value={userDoc?.name}
              editing={editing}
              input={name}
              onChange={setName}
              editable={!saving}
              autoCapitalize="words"
            />
            <DetailRow label="Email" value={userDoc?.email} muted />
            <DetailRow
              label="Phone"
              value={userDoc?.phone || 'Add phone'}
              editing={editing}
              input={phone}
              onChange={setPhone}
              editable={!saving}
              keyboardType="phone-pad"
              last
            />

            {editing ? (
              <View style={styles.editActions}>
                <GoldButton
                  title="Save"
                  onPress={handleSave}
                  loading={saving}
                />
                <TouchableOpacity
                  style={styles.cancelHit}
                  onPress={() => {
                    setEditing(false);
                    setName(userDoc?.name || '');
                    setPhone(userDoc?.phone || '');
                  }}
                >
                  <Text style={styles.cancelLabel}>Cancel</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Account</Text>
            <MenuRow label="Email me a reset link" onPress={handlePasswordReset} />
            <MenuRow
              label="Phone notification settings"
              onPress={handleNotificationsPress}
            />
            <MenuRow
              label="Privacy policy"
              onPress={() => openURL(LEGAL_URLS.privacy)}
            />
            <MenuRow
              label="Terms of service"
              onPress={() => openURL(LEGAL_URLS.terms)}
            />
            <View style={[styles.menuRow, { borderBottomWidth: 0 }]}>
              <Text style={styles.menuLabel}>App version</Text>
              <Text style={styles.version}>{appVersion}</Text>
            </View>
          </View>

          <TouchableOpacity
            onPress={handleLogout}
            style={styles.signOut}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
          >
            <Text style={styles.signOutText}>Sign out</Text>
          </TouchableOpacity>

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

      <Modal
        visible={deleteVisible}
        transparent
        animationType="slide"
        onRequestClose={closeDelete}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            style={styles.modalSheet}
            contentContainerStyle={{ padding: 20 }}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.cardTitle}>Delete your account</Text>
            <Text style={styles.modalBody}>
              Your login and profile are removed permanently, and you lose access to
              your bookings, weddings, photos and messages in this app. This cannot be
              undone.
            </Text>
            <Text style={styles.modalLabel}>Your password</Text>
            <TextInput
              style={styles.modalInput}
              value={deletePassword}
              onChangeText={setDeletePassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="password"
              editable={!deleting}
              accessibilityLabel="Your password"
              placeholder="Password"
              placeholderTextColor={COLORS.textTertiary}
            />
            <Text style={styles.modalLabel}>Type DELETE to confirm</Text>
            <TextInput
              style={styles.modalInput}
              value={deleteConfirm}
              onChangeText={setDeleteConfirm}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!deleting}
              accessibilityLabel="Type DELETE to confirm"
              placeholder="DELETE"
              placeholderTextColor={COLORS.textTertiary}
            />
            {!!deleteError && <Text style={styles.modalError}>{deleteError}</Text>}
            <TouchableOpacity
              onPress={confirmDeleteAccount}
              disabled={deleting}
              style={[styles.signOut, styles.modalDanger]}
              accessibilityRole="button"
              accessibilityLabel="Delete my account permanently"
              accessibilityState={{ disabled: deleting, busy: deleting }}
            >
              {deleting ? (
                <ActivityIndicator color={COLORS.error} />
              ) : (
                <Text style={styles.signOutText}>Delete permanently</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={closeDelete}
              disabled={deleting}
              style={styles.deleteRow}
              accessibilityRole="button"
            >
              <Text style={styles.cancelLabel}>Keep my account</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={openWebDeletion}
              disabled={deleting}
              style={styles.deleteRow}
              accessibilityRole="link"
            >
              <Text style={styles.deleteText}>Having trouble? Delete on the website instead</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function DetailRow({
  label,
  value,
  muted,
  last,
  editing,
  input,
  onChange,
  editable,
  autoCapitalize,
  keyboardType,
}: {
  label: string;
  value?: string | null;
  muted?: boolean;
  last?: boolean;
  editing?: boolean;
  input?: string;
  onChange?: (v: string) => void;
  editable?: boolean;
  autoCapitalize?: 'words' | 'none';
  keyboardType?: 'phone-pad' | 'default';
}) {
  return (
    <View style={[styles.detailRow, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.detailLabel}>{label}</Text>
      {editing && onChange ? (
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={keyboardType === 'phone-pad'
            ? (value) => onChange(value.replace(/\D/g, '').slice(0, 10))
            : onChange}
          placeholderTextColor={COLORS.textTertiary}
          autoCorrect={false}
          autoCapitalize={autoCapitalize ?? 'none'}
          keyboardType={keyboardType ?? 'default'}
          editable={editable}
          maxLength={keyboardType === 'phone-pad' ? 10 : 80}
        />
      ) : (
        <Text
          style={[styles.detailValue, muted && { color: COLORS.textSecondary }]}
        >
          {value || '—'}
        </Text>
      )}
    </View>
  );
}

function MenuRow({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.menuRow}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
    >
      <Text style={styles.menuLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scrollContent: {
    paddingBottom: 110,
    paddingTop: Platform.OS === 'android' ? 24 : 8,
  },
  identity: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 22,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  avatarInitials: {
    fontSize: 26,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
  },
  name: {
    fontFamily: FONTS.serif,
    fontSize: TYPE.hero,
    color: COLORS.textPrimary,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  identityMeta: {
    marginTop: 8,
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  identityEmail: {
    marginTop: 4,
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    color: COLORS.textTertiary,
    textAlign: 'center',
  },
  weddingCard: {
    marginHorizontal: 20,
    marginBottom: 16,
    padding: 18,
    borderRadius: 16,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  weddingKicker: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.caption,
    letterSpacing: 1.3,
    color: COLORS.accent,
    marginBottom: 6,
  },
  weddingCouple: {
    fontFamily: FONTS.serif,
    fontSize: 24,
    color: COLORS.textPrimary,
  },
  amp: {
    color: COLORS.accent,
    fontFamily: FONTS.serifItalic,
  },
  weddingMeta: {
    marginTop: 6,
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    color: COLORS.textSecondary,
  },
  weddingHint: {
    marginTop: 12,
    fontFamily: FONTS.body,
    fontSize: TYPE.bodySm,
    lineHeight: 21,
    color: COLORS.textSecondary,
  },
  card: {
    marginHorizontal: 20,
    marginBottom: 16,
    padding: 18,
    borderRadius: 16,
    backgroundColor: COLORS.bgCard,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.section,
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  editHit: {
    minHeight: 44,
    minWidth: 52,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  editLabel: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.body,
    color: COLORS.textPrimary,
  },
  detailRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  detailLabel: {
    fontFamily: FONTS.body,
    fontSize: TYPE.caption,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  detailValue: {
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.bodyLg,
    color: COLORS.textPrimary,
  },
  input: {
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.bodyLg,
    color: COLORS.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.accent,
    paddingVertical: 4,
  },
  editActions: {
    marginTop: 18,
    gap: 10,
  },
  cancelHit: {
    minHeight: TAP_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelLabel: {
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.body,
    color: COLORS.textSecondary,
  },
  menuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: TAP_MIN,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  menuLabel: {
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.body,
    color: COLORS.textPrimary,
  },
  version: {
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    color: COLORS.textSecondary,
  },
  signOut: {
    marginHorizontal: 20,
    minHeight: TAP_MIN,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(201,90,79,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: TYPE.button,
    color: COLORS.error,
  },
  deleteRow: {
    marginHorizontal: 20,
    marginTop: 10,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  modalSheet: {
    flexGrow: 0,
    backgroundColor: COLORS.bgCard,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  modalBody: {
    marginTop: 6,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
    lineHeight: 21,
    color: COLORS.textSecondary,
  },
  modalLabel: {
    marginTop: 16,
    marginBottom: 6,
    fontFamily: FONTS.bodyMedium,
    fontSize: TYPE.caption,
    color: COLORS.textSecondary,
  },
  modalInput: {
    minHeight: TAP_MIN,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: TYPE.body,
  },
  modalError: {
    marginTop: 12,
    color: COLORS.error,
    fontFamily: FONTS.body,
    fontSize: TYPE.caption,
  },
  modalDanger: {
    marginHorizontal: 0,
    marginTop: 20,
  },
  deleteText: {
    fontSize: TYPE.caption,
    color: COLORS.textTertiary,
    textDecorationLine: 'underline',
    fontFamily: FONTS.body,
  },
});
