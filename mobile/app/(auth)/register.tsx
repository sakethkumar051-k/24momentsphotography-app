import LegalLinks from '../../components/auth/LegalLinks';
import React, { useState, useEffect, useRef, useMemo } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { beginCustomerRegistration } from '../../lib/registration-state';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { z } from 'zod';
import { auth, db } from '../../lib/firebase';
import { isValidIndianMobile, nameError, normalizeIndianMobile } from '../../lib/validators';
import { LinearGradient } from 'expo-linear-gradient';
import { GoldButton, BrandLogo } from '../../components/ui';
import { StaggerFadeIn, ErrorBannerAnim } from '../../components/auth/AuthEntrance';
import { COLORS, FONTS, RADIUS, TYPE } from '../../constants';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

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

// ── Zod schema ─────────────────────────────────────────────────
const registerSchema = z
  .object({
    name: z.string().superRefine((val, ctx) => {
      const err = nameError(val);
      if (err) ctx.addIssue({ code: 'custom', message: err });
    }),
    email: z.string().email('Please enter a valid email'),
    phone: z.string().refine((s) => isValidIndianMobile(s), {
      message: 'Enter a valid 10-digit Indian mobile (starts with 6–9)',
    }),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

// ── Password strength ──────────────────────────────────────────
type Strength = 'weak' | 'medium' | 'strong';

function getPasswordStrength(pw: string): Strength {
  if (pw.length < 6) return 'weak';
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return 'weak';
  if (score <= 2) return 'medium';
  return 'strong';
}

const STRENGTH_CONFIG: Record<Strength, { label: string; color: string; width: string }> = {
  weak: { label: 'Weak', color: '#EF4444', width: '33%' },
  medium: { label: 'Medium', color: '#F59E0B', width: '66%' },
  strong: { label: 'Strong', color: COLORS.accent, width: '100%' },
};

// ── Firebase error mapping ─────────────────────────────────────
function mapFirebaseError(code: string): string {
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account already exists with this email';
    case 'auth/invalid-email':
      return 'Please enter a valid email address';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters';
    default:
      return 'Registration failed. Please try again';
  }
}

export default function RegisterScreen() {
  const router = useRouter();

  // Form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // Focus state
  const [focusedField, setFocusedField] = useState<string | null>(null);

  // Validation errors (inline)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Loading / server error
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Refs for keyboard chaining
  const emailRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const submittingRef = useRef(false);

  // Auto-dismiss error
  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(''), 4000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  // Password strength
  const strength = useMemo(() => getPasswordStrength(password), [password]);
  const strengthCfg = STRENGTH_CONFIG[strength];

  // ── Validate + Submit ──
  const handleRegister = async () => {
    if (submittingRef.current) return;
    // Clear previous errors
    setFieldErrors({});
    setError('');

    const parsed = registerSchema.safeParse({
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      password,
      confirmPassword,
    });

    if (!parsed.success) {
      const errs: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const key = issue.path[0] as string;
        if (!errs[key]) errs[key] = issue.message;
      });
      setFieldErrors(errs);
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    const finishRegistration = beginCustomerRegistration(parsed.data.email);
    let credential: Awaited<
      ReturnType<typeof createUserWithEmailAndPassword>
    > | null = null;
    try {
      credential = await createUserWithEmailAndPassword(
        auth,
        parsed.data.email,
        parsed.data.password,
      );
      try {
        await setDoc(doc(db, 'users', credential.user.uid), {
          uid: credential.user.uid,
          role: 'customer',
          name: parsed.data.name,
          email: parsed.data.email.toLowerCase(),
          phone: normalizeIndianMobile(parsed.data.phone),
          fcmToken: null,
          isActive: true,
          profilePhotoUrl: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (firestoreErr) {
        // Roll back the half-created auth user so the email isn't orphaned.
        try {
          await credential.user.delete();
        } catch {
          // An interrupted rollback must not leave an unprofiled account
          // signed in. The user can retry signing in or contact the studio.
          await signOut(auth).catch(() => {});
        }
        throw firestoreErr;
      }
      // useAuth hook handles routing to customer stack
    } catch (err: any) {
      setError(mapFirebaseError(err?.code ?? ''));
    } finally {
      finishRegistration();
      submittingRef.current = false;
      setLoading(false);
    }
  };

  // ── Inline input helper ──
  const renderInput = (
    label: string,
    value: string,
    onChange: (t: string) => void,
    fieldKey: string,
    opts: {
      placeholder: string;
      delay: number;
      ref?: React.RefObject<TextInput | null>;
      nextRef?: React.RefObject<TextInput | null>;
      keyboardType?: 'email-address' | 'phone-pad' | 'default';
      autoCapitalize?: 'none' | 'words';
      secure?: boolean;
      showToggle?: boolean;
      showState?: boolean;
      toggleShow?: () => void;
      prefix?: string;
    },
  ) => {
    const isFocused = focusedField === fieldKey;
    const hasError = !!fieldErrors[fieldKey];

    return (
      <StaggerFadeIn delay={opts.delay} duration={400} offsetY={14}>
        <Text style={styles.inputLabel}>{label}</Text>
        <View
          style={[
            styles.inputContainer,
            isFocused && styles.inputFocused,
            hasError && styles.inputError,
          ]}
        >
          {opts.prefix && (
            <Text style={styles.phonePrefixText}>{opts.prefix}</Text>
          )}
          <TextInput
            accessibilityLabel={label}
            autoComplete={fieldKey === 'name' ? 'name' : fieldKey === 'email' ? 'email' : fieldKey === 'phone' ? 'tel' : 'new-password'}
            ref={opts.ref}
            style={[styles.input, { flex: 1 }]}
            placeholder={opts.placeholder}
            placeholderTextColor={COLORS.textTertiary}
            keyboardType={opts.keyboardType ?? 'default'}
            autoCapitalize={opts.autoCapitalize ?? 'none'}
            autoCorrect={false}
            secureTextEntry={opts.secure && !opts.showState}
            value={value}
            onChangeText={onChange}
            onFocus={() => setFocusedField(fieldKey)}
            onBlur={() => setFocusedField(null)}
            editable={!loading}
            returnKeyType={opts.nextRef ? 'next' : 'done'}
            onSubmitEditing={() => opts.nextRef?.current?.focus()}
          />
          {opts.showToggle && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`${opts.showState ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
              disabled={loading}
              onPress={opts.toggleShow}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.eyeButton}
            >
              <Ionicons
                name={opts.showState ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={COLORS.textSecondary}
              />
            </TouchableOpacity>
          )}
        </View>
        {hasError && (
          <Text style={styles.fieldErrorText}>{fieldErrors[fieldKey]}</Text>
        )}
      </StaggerFadeIn>
    );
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
          <View style={styles.goldRule} />
        </StaggerFadeIn>

        <StaggerFadeIn delay={180} duration={520} offsetY={24} style={styles.formWrap}>
          <View style={styles.frame}>
            <View style={styles.frameInner}>
          <Text style={styles.kicker}>THE STUDIO</Text>
          <Text style={styles.welcomeText}>Join the studio</Text>
          <Text style={styles.subtitleText}>
              Create an account to book sessions and follow your studio updates.
          </Text>

          {/* Full Name */}
          {renderInput('Full Name', name, setName, 'name', {
            placeholder: 'John Doe',
            delay: 300,
            autoCapitalize: 'words',
            nextRef: emailRef,
          })}

          {/* Email */}
          {renderInput('Email', email, setEmail, 'email', {
            placeholder: 'you@example.com',
            delay: 350,
            keyboardType: 'email-address',
            ref: emailRef,
            nextRef: phoneRef,
          })}

          {/* Phone */}
          {renderInput('Phone Number', phone, (value) => setPhone(normalizeIndianMobile(value).slice(0, 10)), 'phone', {
            placeholder: '98765 43210',
            delay: 400,
            keyboardType: 'phone-pad',
            ref: phoneRef,
            nextRef: passwordRef,
            prefix: '+91',
          })}

          {/* Password */}
          {renderInput('Password', password, setPassword, 'password', {
            placeholder: 'Min 6 characters',
            delay: 450,
            secure: true,
            showToggle: true,
            showState: showPassword,
            toggleShow: () => setShowPassword((p) => !p),
            ref: passwordRef,
            nextRef: confirmRef,
          })}

          {/* Password strength indicator */}
          {password.length > 0 && (
            <View style={styles.strengthRow}>
              <View style={styles.strengthBarBg}>
                <View
                  style={[
                    styles.strengthBarFill,
                    {
                      width: strengthCfg.width as any,
                      backgroundColor: strengthCfg.color,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.strengthLabel, { color: strengthCfg.color }]}>
                {strengthCfg.label}
              </Text>
            </View>
          )}

          {/* Confirm Password */}
          {renderInput(
            'Confirm Password',
            confirmPassword,
            setConfirmPassword,
            'confirmPassword',
            {
              placeholder: 'Re-enter password',
              delay: 500,
              secure: true,
              showToggle: true,
              showState: showConfirm,
              toggleShow: () => setShowConfirm((p) => !p),
              ref: confirmRef,
            },
          )}

          <View style={{ height: 20 }} />

          {/* Submit */}
          <StaggerFadeIn delay={550} duration={400} offsetY={10}>
            <GoldButton
              title="Join the studio"
              onPress={handleRegister}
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

          {/* Divider */}
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Login link */}
          <TouchableOpacity
            style={styles.loginRow}
            accessibilityRole="link"
            accessibilityLabel="Sign in"
            onPress={() => router.back()}
            disabled={loading}
          >
            <Text style={styles.loginText}>Already have an account? </Text>
            <Text style={styles.loginAccent}>Sign in</Text>
          </TouchableOpacity>
          <LegalLinks />

          <View style={{ height: 12 }} />
            </View>
          </View>
        </StaggerFadeIn>
      </ScrollView>

      {/* Loading overlay */}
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
    paddingBottom: 28,
  },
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
    paddingTop: 20,
    paddingBottom: 8,
    minHeight: SCREEN_HEIGHT * 0.2,
    justifyContent: 'center',
  },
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
    paddingTop: 6,
    paddingBottom: 20,
  },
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
    paddingVertical: 20,
  },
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
    marginBottom: 12,
  },

  // ── Input ──
  inputLabel: {
    fontSize: 12,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    letterSpacing: 0.5,
    marginBottom: 6,
    marginTop: 14,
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
  inputError: {
    borderColor: COLORS.error,
  },
  input: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontFamily: FONTS.body,
    height: '100%',
  },
  phonePrefixText: {
    fontSize: 15,
    fontFamily: FONTS.bodyMedium,
    color: COLORS.textSecondary,
    marginRight: 8,
  },
  eyeButton: {
    paddingLeft: 8,
  },
  fieldErrorText: {
    color: COLORS.error,
    fontSize: 12,
    fontFamily: FONTS.body,
    marginTop: 4,
  },

  // ── Password strength ──
  strengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 10,
  },
  strengthBarBg: {
    flex: 1,
    height: 4,
    backgroundColor: COLORS.bgElevated,
    borderRadius: 2,
    overflow: 'hidden',
  },
  strengthBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  strengthLabel: {
    fontSize: 11,
    fontFamily: FONTS.bodyMedium,
    minWidth: 52,
    textAlign: 'right',
  },

  // ── Error banner ──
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

  // ── Divider ──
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

  // ── Login link ──
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  loginText: {
    fontSize: 14,
    fontFamily: FONTS.body,
    color: COLORS.textSecondary,
  },
  loginAccent: {
    fontSize: 14,
    fontFamily: FONTS.bodySemiBold,
    color: COLORS.accent,
  },

  // ── Loading overlay ──
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(10, 10, 15, 0.3)',
  },
});
