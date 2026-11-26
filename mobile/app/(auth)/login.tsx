import LegalLinks from '../../components/auth/LegalLinks';
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  useWindowDimensions,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { emailError } from '../../lib/validators';
import { LinearGradient } from 'expo-linear-gradient';
import { GoldButton, BrandLogo } from '../../components/ui';
import { StaggerFadeIn, ErrorBannerAnim } from '../../components/auth/AuthEntrance';
import { COLORS, FONTS, RADIUS, TYPE } from '../../constants';
import { useAuth } from '../../hooks/useAuth';

function mapFirebaseError(code: string): string {
  switch (code) {
    case 'auth/user-not-found':
      return 'No account found with this email';
    case 'auth/wrong-password':
      return 'Incorrect password. Try again';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait';
    case 'auth/invalid-email':
      return 'Please enter a valid email address';
    case 'auth/invalid-credential':
      return 'Invalid email or password';
    case 'auth/user-disabled':
      return 'This account has been disabled';
    default:
      return 'Sign in failed. Please try again';
  }
}

function FilmSprockets({ side }: { side: 'left' | 'right' }) {
  return (
    <View
      pointerEvents="none"
      style={[styles.sprocketCol, side === 'left' ? { left: 8 } : { right: 8 }]}
    >
      {Array.from({ length: 14 }).map((_, i) => (
        <View key={i} style={styles.sprocketHole} />
      ))}
    </View>
  );
}

export default function LoginScreen() {
  const router = useRouter();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = height - insets.top - insets.bottom < 760;
  const veryCompact = height - insets.top - insets.bottom < 650;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const passwordRef = useRef<TextInput>(null);
  // Account problems found after sign-in (deactivated, no access, missing
  // profile) sign the person straight back out, which clears the hook's
  // error a moment later — so keep the message here until they try again.
  const { error: authError } = useAuth();
  const [accountNotice, setAccountNotice] = useState('');
  useEffect(() => {
    if (authError) setAccountNotice(authError);
  }, [authError]);

  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(''), 4000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  const handleSignIn = async () => {
    const trimmedEmail = email.trim();
    const mailErr = emailError(trimmedEmail);
    if (mailErr) {
      setError(mailErr);
      return;
    }
    if (!password) {
      setError('Enter your password');
      return;
    }
    setLoading(true);
    setError('');
    setAccountNotice('');
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err: any) {
      setError(mapFirebaseError(err?.code ?? ''));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <LinearGradient
          colors={['rgba(201,168,76,0.20)', 'rgba(7,7,6,0)', 'rgba(201,168,76,0.08)']}
          locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <FilmSprockets side="left" />
        <FilmSprockets side="right" />

        <ScrollView
          contentContainerStyle={[styles.scrollContent, compact && styles.scrollContentCompact]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <StaggerFadeIn style={[styles.logoSection, compact && styles.logoSectionCompact]} duration={600} offsetY={20}>
            <BrandLogo variant="auth" imageStyle={compact ? { width: veryCompact ? 82 : 108, height: veryCompact ? 92 : 121 } : undefined} />
            <Text style={styles.heroTagline}>
              Capturing moments. Defining legacies.
            </Text>
            <View style={styles.goldRule} />
          </StaggerFadeIn>

          <StaggerFadeIn delay={180} duration={520} offsetY={24} style={[styles.formWrap, compact && styles.formWrapCompact]}>
            <View style={styles.frame}>
              <View style={[styles.frameInner, compact && styles.frameInnerCompact]}>
                <Text style={styles.kicker}>THE STUDIO</Text>
                <Text style={styles.welcomeText}>Welcome back</Text>
                <Text style={[styles.subtitleText, compact && styles.subtitleTextCompact]}>
                  Sign in to see your bookings, your work and updates.
                </Text>

                <StaggerFadeIn delay={360} duration={400} offsetY={12}>
                  <Text style={styles.inputLabel}>Email</Text>
                  <View
                    style={[
                      styles.inputContainer,
                      emailFocused && styles.inputFocused,
                    ]}
                  >
                    <Ionicons
                      name="mail-outline"
                      size={18}
                      color={emailFocused ? COLORS.accent : COLORS.textTertiary}
                    />
                    <TextInput
                      accessibilityLabel="Email"
                      autoComplete="email"
                      textContentType="username"
                      style={styles.input}
                      placeholder="you@example.com"
                      placeholderTextColor={COLORS.textTertiary}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      value={email}
                      onChangeText={setEmail}
                      onFocus={() => setEmailFocused(true)}
                      onBlur={() => setEmailFocused(false)}
                      editable={!loading}
                      returnKeyType="next"
                      onSubmitEditing={() => passwordRef.current?.focus()}
                    />
                  </View>
                </StaggerFadeIn>

                <StaggerFadeIn delay={460} duration={400} offsetY={12}>
                  <Text style={styles.inputLabel}>Password</Text>
                  <View
                    style={[
                      styles.inputContainer,
                      passwordFocused && styles.inputFocused,
                    ]}
                  >
                    <Ionicons
                      name="lock-closed-outline"
                      size={18}
                      color={passwordFocused ? COLORS.accent : COLORS.textTertiary}
                    />
                    <TextInput
                      accessibilityLabel="Password"
                      autoComplete="current-password"
                      textContentType="password"
                      ref={passwordRef}
                      style={[styles.input, { flex: 1 }]}
                      placeholder="Enter your password"
                      placeholderTextColor={COLORS.textTertiary}
                      secureTextEntry={!showPassword}
                      value={password}
                      onChangeText={setPassword}
                      onFocus={() => setPasswordFocused(true)}
                      onBlur={() => setPasswordFocused(false)}
                      editable={!loading}
                      returnKeyType="done"
                      onSubmitEditing={handleSignIn}
                    />
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                      disabled={loading}
                      onPress={() => setShowPassword((p) => !p)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      style={styles.eyeButton}
                    >
                      <Ionicons
                        name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                        size={20}
                        color={COLORS.textSecondary}
                      />
                    </TouchableOpacity>
                  </View>
                </StaggerFadeIn>

                <TouchableOpacity
                  style={[styles.forgotRow, compact && styles.forgotRowCompact]}
                  disabled={loading}
                  onPress={async () => {
                    if (loading) return;
                    const target = email.trim();
                    if (!target) {
                      setError('Enter your email first, then tap Forgot password');
                      return;
                    }
                    try {
                      await sendPasswordResetEmail(auth, target);
                      Alert.alert(
                        'Reset link sent',
                        `If an account exists for ${target}, a password reset email is on its way. Check your inbox and spam folder.`,
                      );
                    } catch (err: any) {
                      setError(mapFirebaseError(err?.code ?? ''));
                    }
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Send password reset email"
                >
                  <Text style={styles.forgotText}>Forgot password?</Text>
                </TouchableOpacity>

                <StaggerFadeIn delay={560} duration={400} offsetY={10}>
                  <GoldButton
                    title="Enter the studio"
                    onPress={handleSignIn}
                    loading={loading}
                    disabled={loading}
                  />
                </StaggerFadeIn>

                <ErrorBannerAnim visible={(error || accountNotice) !== ''} style={styles.errorBanner}>
                  <Ionicons
                    name="alert-circle"
                    size={18}
                    color={COLORS.error}
                    style={{ marginRight: 8 }}
                  />
                  <Text style={styles.errorText} accessibilityLiveRegion="polite">
                    {error || accountNotice}
                  </Text>
                </ErrorBannerAnim>

                <View style={[styles.dividerRow, compact && styles.dividerRowCompact]}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.dividerText}>or</Text>
                  <View style={styles.dividerLine} />
                </View>

                <TouchableOpacity
                  style={styles.registerRow}
                  accessibilityRole="link"
                  accessibilityLabel="Create account"
                  onPress={() => router.push('/(auth)/register')}
                  disabled={loading}
                >
                  <Text style={styles.registerText}>New customer? </Text>
                  <Text style={styles.registerAccent}>Create account</Text>
                </TouchableOpacity>
                <LegalLinks />
              </View>
            </View>
          </StaggerFadeIn>
        </ScrollView>

        {loading && <View style={styles.loadingOverlay} />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#070706',
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingBottom: 16,
  },
  scrollContentCompact: { paddingBottom: 6 },
  sprocketCol: {
    position: 'absolute',
    top: 24,
    bottom: 24,
    width: 10,
    justifyContent: 'space-between',
    zIndex: 1,
  },
  sprocketHole: {
    width: 8,
    height: 8,
    borderRadius: 1.5,
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.28)',
    backgroundColor: 'rgba(201,168,76,0.06)',
  },
  logoSection: {
    alignItems: 'center',
    paddingTop: 28,
    paddingBottom: 8,
  },
  logoSectionCompact: { paddingTop: 4, paddingBottom: 0 },
  heroTagline: {
    marginTop: 12,
    color: 'rgba(232,220,196,0.72)',
    fontSize: TYPE.bodySm,
    fontFamily: FONTS.serifItalic,
    letterSpacing: 0.2,
  },
  goldRule: {
    marginTop: 16,
    width: 48,
    height: 1,
    backgroundColor: 'rgba(201,168,76,0.55)',
  },
  formWrap: {
    paddingHorizontal: 28,
    paddingTop: 10,
  },
  formWrapCompact: { paddingTop: 4, paddingHorizontal: 20 },
  frame: {
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.28)',
    backgroundColor: 'rgba(12,12,11,0.86)',
    padding: 6,
  },
  frameInner: {
    borderWidth: 1,
    borderColor: 'rgba(201,168,76,0.10)',
    paddingHorizontal: 20,
    paddingVertical: 22,
  },
  frameInnerCompact: { paddingVertical: 12, paddingHorizontal: 14 },
  kicker: {
    fontSize: TYPE.caption,
    fontFamily: FONTS.bodySemiBold,
    letterSpacing: 2.2,
    color: COLORS.accent,
    marginBottom: 8,
  },
  welcomeText: {
    fontSize: 28,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitleText: {
    fontSize: TYPE.bodySm,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    lineHeight: 21,
    marginBottom: 18,
  },
  subtitleTextCompact: { marginBottom: 7, lineHeight: 18 },
  inputLabel: {
    fontSize: TYPE.caption,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
    marginBottom: 6,
    marginTop: 12,
  },
  inputContainer: {
    backgroundColor: 'rgba(22,20,16,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 54,
  },
  inputFocused: {
    borderColor: 'rgba(201,168,76,0.55)',
    backgroundColor: 'rgba(22,20,16,0.95)',
  },
  input: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: TYPE.body,
    fontFamily: FONTS.body,
    height: '100%',
  },
  eyeButton: {
    paddingLeft: 4,
  },
  forgotRow: {
    alignSelf: 'flex-end',
    marginTop: 10,
    marginBottom: 18,
    minHeight: 36,
    justifyContent: 'center',
  },
  forgotRowCompact: { marginTop: 3, marginBottom: 7 },
  forgotText: {
    fontSize: TYPE.bodySm,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.errorBg,
    borderRadius: RADIUS.md,
    padding: 14,
    marginTop: 16,
    borderWidth: 1,
    borderColor: 'rgba(201,90,79,0.28)',
  },
  errorText: {
    color: COLORS.error,
    fontSize: TYPE.bodySm,
    fontFamily: FONTS.body,
    flex: 1,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
  },
  dividerRowCompact: { marginVertical: 7 },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.border,
  },
  dividerText: {
    fontSize: TYPE.caption,
    fontFamily: FONTS.body,
    color: COLORS.textTertiary,
    marginHorizontal: 14,
  },
  registerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingVertical: 6,
    minHeight: 44,
    alignItems: 'center',
  },
  registerText: {
    fontSize: TYPE.bodySm,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  registerAccent: {
    fontSize: TYPE.bodySm,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(7, 7, 6, 0.28)',
  },
});
