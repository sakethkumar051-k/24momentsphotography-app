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
  MAX_FONT_SCALE,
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
          <Text style={styles.screenTitle} accessibilityRole="header" maxFontSizeMultiplier={MAX_FONT_SCALE}>
            Profile
          </Text>

          <View style={styles.identity}>
            <View style={styles.avatar}>
              <Text style={styles.avatarInitials} maxFontSizeMultiplier={MAX_FONT_SCALE}>{getInitials()}</Text>
            </View>
            <View style={styles.identityText}>
              <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {userDoc?.name || 'Your profile'}
              </Text>
              <Text style={styles.identityMeta} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                {userDoc?.phone || 'Add phone'}
              </Text>
              {!!userDoc?.email && (
                <Text style={styles.identityEmail} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  {userDoc.email}
                </Text>
              )}
            </View>
          </View>

          {wedding ? (
            <>
              <Text style={styles.groupTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Your wedding</Text>
              <TouchableOpacity
                style={[styles.group, styles.weddingCard]}
                activeOpacity={0.85}
                onPress={() =>
                  router.push(`/(customer)/wedding/${wedding.id}` as never)
                }
                accessibilityRole="button"
                accessibilityLabel={`Open wedding of ${wedding.brideName} and ${wedding.groomName}`}
              >
                <View style={styles.weddingTop}>
                  <View style={styles.iconTile}>
                    <Ionicons name="heart-outline" size={20} color={COLORS.textPrimary} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {wedding.brideName} & {wedding.groomName}
                    </Text>
                    <Text style={styles.rowSubtitle} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                      {wedding.weddingDate?.toDate?.()
                        ? formatDate(wedding.weddingDate.toDate())
                        : 'Date not fixed'}
                      {wedding.primaryLocation
                        ? ` · ${wedding.primaryLocation}`
                        : ''}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.textTertiary} />
                </View>
                <Text style={styles.weddingHint} maxFontSizeMultiplier={MAX_FONT_SCALE}>
                  Bride and groom families share this login. Open the wedding to
                  switch between both sides.
                </Text>
              </TouchableOpacity>
            </>
          ) : null}

          <View style={styles.groupHead}>
            <Text style={[styles.groupTitle, styles.groupTitleInline]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              Your details
            </Text>
            {!editing ? (
              <TouchableOpacity
                onPress={() => setEditing(true)}
                style={styles.editHit}
                accessibilityRole="button"
                accessibilityLabel="Edit name and phone"
              >
                <Text style={styles.editLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Edit</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <View style={[styles.group, styles.detailsGroup]}>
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
                  accessibilityRole="button"
                  onPress={() => {
                    setEditing(false);
                    setName(userDoc?.name || '');
                    setPhone(userDoc?.phone || '');
                  }}
                >
                  <Text style={styles.cancelLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Cancel</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          <Text style={styles.groupTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>Account</Text>
          <View style={styles.group}>
            <MenuRow icon="key-outline" label="Email me a reset link" onPress={handlePasswordReset} />
            <MenuRow
              icon="notifications-outline"
              label="Phone notification settings"
              onPress={handleNotificationsPress}
            />
            <MenuRow
              icon="shield-checkmark-outline"
              label="Privacy policy"
              onPress={() => openURL(LEGAL_URLS.privacy)}
            />
            <MenuRow
              icon="document-text-outline"
              label="Terms of service"
              onPress={() => openURL(LEGAL_URLS.terms)}
            />
            <View style={[styles.menuRow, styles.menuRowLast]}>
              <View style={styles.iconTile}>
                <Ionicons name="information-circle-outline" size={20} color={COLORS.textPrimary} />
              </View>
              <Text style={styles.menuLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>App version</Text>
              <Text style={styles.version} maxFontSizeMultiplier={MAX_FONT_SCALE}>{appVersion}</Text>
            </View>
          </View>

          <View style={[styles.group, styles.signOutGroup]}>
            <TouchableOpacity
              onPress={handleLogout}
              style={[styles.menuRow, styles.menuRowLast]}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
            >
              <View style={styles.iconTile}>
                <Ionicons name="log-out-outline" size={20} color={COLORS.textPrimary} />
              </View>
              <Text style={styles.menuLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>Sign out</Text>
            </TouchableOpacity>
          </View>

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
            <View style={styles.sheetHandle} />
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
              style={styles.modalDanger}
              accessibilityRole="button"
              accessibilityLabel="Delete my account permanently"
              accessibilityState={{ disabled: deleting, busy: deleting }}
            >
              {deleting ? (
                <ActivityIndicator color={COLORS.error} />
              ) : (
                <Text style={styles.modalDangerText}>Delete permanently</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={closeDelete}
              disabled={deleting}
              style={styles.modalLink}
              accessibilityRole="button"
            >
              <Text style={styles.cancelLabel}>Keep my account</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={openWebDeletion}
              disabled={deleting}
              style={styles.modalLink}
              accessibilityRole="link"
            >
              <Text style={styles.webDeleteText}>Having trouble? Delete on the website instead</Text>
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
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={styles.menuRow}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.iconTile}>
        <Ionicons name={icon} size={20} color={COLORS.textPrimary} />
      </View>
      <Text style={styles.menuLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>{label}</Text>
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
    paddingBottom: 120,
    paddingTop: Platform.OS === 'android' ? 24 : 8,
  },
  screenTitle: {
    marginHorizontal: 20,
    marginTop: 8,
    marginBottom: 20,
    fontFamily: FONTS.heading,
    fontSize: 30,
    letterSpacing: -0.6,
    color: COLORS.textPrimary,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginHorizontal: 20,
    marginBottom: 28,
    padding: 18,
    borderRadius: 20,
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.accentBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 22,
    fontFamily: FONTS.heading,
    color: COLORS.accent,
  },
  identityText: {
    flex: 1,
  },
  name: {
    fontFamily: FONTS.heading,
    fontSize: 21,
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  identityMeta: {
    marginTop: 4,
    fontFamily: FONTS.body,
    fontSize: 15,
    color: COLORS.textSecondary,
  },
  identityEmail: {
    marginTop: 2,
    fontFamily: FONTS.body,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  groupHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 20,
    marginBottom: 4,
  },
  groupTitle: {
    marginHorizontal: 20,
    marginBottom: 10,
    fontFamily: FONTS.headingMedium,
    fontSize: 18,
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  groupTitleInline: {
    marginHorizontal: 0,
    marginBottom: 0,
  },
  group: {
    marginHorizontal: 20,
    marginBottom: 28,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: COLORS.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  detailsGroup: {
    paddingVertical: 4,
  },
  weddingCard: {
    paddingVertical: 16,
  },
  weddingTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  rowSubtitle: {
    marginTop: 2,
    fontFamily: FONTS.body,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  weddingHint: {
    marginTop: 12,
    fontFamily: FONTS.body,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontFamily: FONTS.headingMedium,
    fontSize: TYPE.section,
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  editHit: {
    minHeight: 48,
    minWidth: 52,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  editLabel: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15.5,
    color: COLORS.accent,
  },
  detailRow: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  detailLabel: {
    fontFamily: FONTS.body,
    fontSize: 13.5,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  detailValue: {
    fontFamily: FONTS.bodyMedium,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  input: {
    minHeight: 48,
    fontFamily: FONTS.bodyMedium,
    fontSize: 16,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.inputFocusBorder,
    paddingHorizontal: 14,
    marginTop: 4,
  },
  editActions: {
    marginTop: 16,
    marginBottom: 12,
    gap: 6,
  },
  cancelHit: {
    minHeight: TAP_MIN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelLabel: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 15.5,
    color: COLORS.textSecondary,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 60,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  menuRowLast: {
    borderBottomWidth: 0,
  },
  menuLabel: {
    flex: 1,
    fontFamily: FONTS.bodySemiBold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  version: {
    fontFamily: FONTS.body,
    fontSize: 15,
    color: COLORS.textSecondary,
  },
  signOutGroup: {
    marginBottom: 8,
  },
  deleteRow: {
    marginHorizontal: 20,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteText: {
    fontSize: 14,
    color: COLORS.error,
    fontFamily: FONTS.bodyMedium,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  modalSheet: {
    flexGrow: 0,
    backgroundColor: COLORS.bgCard,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.borderStrong,
    marginBottom: 16,
  },
  modalBody: {
    marginTop: 6,
    fontFamily: FONTS.body,
    fontSize: 15.5,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  modalLabel: {
    marginTop: 18,
    marginBottom: 8,
    fontFamily: FONTS.bodyMedium,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  modalInput: {
    minHeight: TAP_MIN,
    backgroundColor: COLORS.bgElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    color: COLORS.textPrimary,
    fontFamily: FONTS.body,
    fontSize: 16,
  },
  modalError: {
    marginTop: 12,
    color: COLORS.error,
    fontFamily: FONTS.body,
    fontSize: 14,
  },
  modalDanger: {
    marginTop: 22,
    minHeight: TAP_MIN,
    borderRadius: 14,
    backgroundColor: COLORS.errorBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDangerText: {
    fontFamily: FONTS.bodySemiBold,
    fontSize: 16.5,
    color: COLORS.error,
  },
  modalLink: {
    marginTop: 6,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webDeleteText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textDecorationLine: 'underline',
    fontFamily: FONTS.body,
  },
});
