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
  Dimensions,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { emailError } from '../../lib/validators';
import { LinearGradient } from 'expo-linear-gradient';
import { GoldButton, BrandLogo, GlassView } from '../../components/ui';
import { StaggerFadeIn, ErrorBannerAnim } from '../../components/auth/AuthEntrance';
import { COLORS, FONTS, RADIUS } from '../../constants';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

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

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const passwordRef = useRef<TextInput>(null);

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
      {/* Ambient golden glow */}
      <View pointerEvents="none" style={styles.ambientTop}>
        <LinearGradient
          colors={['rgba(201,168,76,0.25)', 'rgba(201,168,76,0)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View pointerEvents="none" style={styles.ambientBottom}>
        <LinearGradient
          colors={['rgba(201,168,76,0)', 'rgba(201,168,76,0.10)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <StaggerFadeIn style={styles.logoSection} duration={600} offsetY={20}>
          <BrandLogo variant="auth" />
          <Text style={styles.heroTagline}>
            Capturing moments. Defining legacies.
          </Text>
        </StaggerFadeIn>

        <StaggerFadeIn delay={200} duration={520} offsetY={28} style={styles.formCardWrap}>
          <GlassView variant="modal" style={styles.formCard}>
          <Text style={styles.welcomeText}>Welcome back</Text>
          <Text style={styles.subtitleText}>Sign in to continue</Text>

          <StaggerFadeIn delay={400} duration={400} offsetY={12}>
            <Text style={styles.inputLabel}>Email</Text>
            <View
              style={[
                styles.inputContainer,
                emailFocused && styles.inputFocused,
              ]}
            >
              <TextInput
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

          <StaggerFadeIn delay={500} duration={400} offsetY={12}>
            <Text style={styles.inputLabel}>Password</Text>
            <View
              style={[
                styles.inputContainer,
                passwordFocused && styles.inputFocused,
              ]}
            >
              <TextInput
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
            style={styles.forgotRow}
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

          <StaggerFadeIn delay={600} duration={400} offsetY={10}>
            <GoldButton
              title="Sign In"
              onPress={handleSignIn}
              loading={loading}
              disabled={loading}
            />
          </StaggerFadeIn>

          <ErrorBannerAnim visible={error !== ''} style={styles.errorBanner}>
            <Ionicons
              name="alert-circle"
              size={18}
              color={COLORS.error}
              style={{ marginRight: 8 }}
            />
            <Text style={styles.errorText}>{error}</Text>
          </ErrorBannerAnim>

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or</Text>
            <View style={styles.dividerLine} />
          </View>

          <TouchableOpacity
            style={styles.registerRow}
            onPress={() => router.push('/(auth)/register')}
            disabled={loading}
          >
            <Text style={styles.registerText}>New customer? </Text>
            <Text style={styles.registerAccent}>Create account</Text>
          </TouchableOpacity>
          </GlassView>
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
    backgroundColor: COLORS.bg,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    minHeight: SCREEN_HEIGHT,
  },
  ambientTop: {
    position: 'absolute',
    top: -80,
    left: -80,
    right: -80,
    height: 380,
  },
  ambientBottom: {
    position: 'absolute',
    bottom: -100,
    left: -60,
    right: -60,
    height: 300,
  },
  logoSection: {
    flex: 0.4,
    minHeight: SCREEN_HEIGHT * 0.38,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 20,
  },
  heroTagline: {
    marginTop: 14,
    color: 'rgba(245,245,240,0.55)',
    fontSize: 13,
    fontFamily: FONTS.body,
    letterSpacing: 0.3,
  },
  formCardWrap: {
    flex: 0.6,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  formCard: {
    padding: 26,
    paddingTop: 28,
    borderRadius: 28,
    overflow: 'hidden',
  },
  welcomeText: {
    fontSize: 26,
    fontFamily: FONTS.heading,
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  subtitleText: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
    marginBottom: 24,
  },
  inputLabel: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
    marginBottom: 6,
    marginTop: 16,
  },
  inputContainer: {
    backgroundColor: 'rgba(22,22,31,0.6)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
  },
  inputFocused: {
    borderColor: 'rgba(201,168,76,0.5)',
    backgroundColor: 'rgba(22,22,31,0.8)',
  },
  input: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 15,
    fontFamily: FONTS.body,
    height: '100%',
  },
  eyeButton: {
    paddingLeft: 8,
  },
  forgotRow: {
    alignSelf: 'flex-end',
    marginTop: 8,
    marginBottom: 20,
  },
  forgotText: {
    fontSize: 13,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.accent,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderRadius: RADIUS.md,
    padding: 14,
    marginTop: 16,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.2)',
  },
  errorText: {
    color: COLORS.error,
    fontSize: 13,
    fontFamily: FONTS.body,
    flex: 1,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.border,
  },
  dividerText: {
    fontSize: 13,
    fontFamily: FONTS.body,
    color: COLORS.textTertiary,
    marginHorizontal: 14,
  },
  registerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  registerText: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  registerAccent: {
    fontSize: 14,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(10, 10, 15, 0.3)',
  },
});
