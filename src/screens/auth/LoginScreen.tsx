import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CircleAlert,
  Eye,
  EyeOff,
  Lock,
  MessageSquareText,
  Phone,
  ShieldCheck,
} from 'lucide-react-native';
import { ApiError } from '../../api/client';
import { colors } from '../../theme/colors';
import { mobileInput } from '../../utils/phone';
import { PASSWORD_MAX, PASSWORD_MIN } from './createAccountForm';

/** The "DB · Doctors Booking" wordmark (604 × 108, transparent). */
const LOGO = require('../../assets/db_booking_logo_v2.png');
const LOGO_RATIO = 604 / 108;

/** The field's 10 digits as a mobile number (starts with 6–9), else null. */
const toMobile = (digits: string) =>
  /^[6-9]\d{9}$/.test(digits) ? digits : null;

type Props = {
  /** Resolves when signed in; throw an Error to show its message. */
  onSignIn: (mobile: string, password: string) => Promise<void> | void;
  /**
   * The clinic registered this number at the desk and it has no password yet
   * (sign-in threw PASSWORD_NOT_SET): set it and sign in. Throw to show the
   * error.
   */
  onSetFirstPassword?: (
    mobile: string,
    password: string,
  ) => Promise<void> | void;
  /** Gets the number typed so far (if a full one), to fill in there. */
  onForgotPassword: (mobile?: string) => void;
  onSignInWithOtp: () => void;
  /** "New patient? Create account" */
  onCreateAccount: () => void;
};

type FieldKey = 'mobile' | 'password' | 'newPassword' | 'confirmPassword';

/** "9876543210" → "98765 43210" */
const spaced = (mobile: string) => `${mobile.slice(0, 5)} ${mobile.slice(5)}`;

export default function LoginScreen({
  onSignIn,
  onSetFirstPassword,
  onForgotPassword,
  onSignInWithOtp,
  onCreateAccount,
}: Props) {
  const insets = useSafeAreaInsets();
  const passwordRef = useRef<TextInputInstance>(null);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [focused, setFocused] = useState<FieldKey | null>(null);
  // First sign-in of a number the clinic registered: choose a password.
  const [setupMobile, setSetupMobile] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const confirmRef = useRef<TextInputInstance>(null);

  // Keyboard: once it opens, bring the form up (the logo scrolls away).
  const scrollRef = useRef<ScrollViewInstance>(null);
  const cardY = useRef(0);
  const viewport = useRef(0);

  const handleSignIn = async () => {
    if (submitting) {
      return;
    }
    const mobile = toMobile(phone);
    if (!mobile) {
      setError('Enter your 10-digit mobile number.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSignIn(mobile, password);
    } catch (e) {
      if (
        e instanceof ApiError &&
        e.code === 'PASSWORD_NOT_SET' &&
        onSetFirstPassword
      ) {
        // Registered by the clinic, no password yet: choose one now.
        setSetupMobile(mobile);
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setError(
          e instanceof Error ? e.message : 'Sign in failed. Please try again.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetPassword = async () => {
    if (submitting || !setupMobile || !onSetFirstPassword) {
      return;
    }
    if (
      newPassword.length < PASSWORD_MIN ||
      newPassword.length > PASSWORD_MAX
    ) {
      setError(
        `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`,
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSetFirstPassword(setupMobile, newPassword);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not save. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const backToSignIn = () => {
    setSetupMobile(null);
    setPassword('');
    setError(null);
  };

  const errorBox = error ? (
    <View
      testID="login-error"
      style={styles.errorBox}
      accessibilityLiveRegion="polite"
    >
      <CircleAlert size={16} color={colors.error} />
      <Text style={styles.errorText}>{error}</Text>
    </View>
  ) : null;

  const focusProps = (key: FieldKey) => ({
    onFocus: () => setFocused(key),
    onBlur: () => setFocused(f => (f === key ? null : f)),
  });

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      // Edge-to-edge Android no longer resizes the window for the keyboard,
      // so pad on both platforms: the page shrinks to the space above it.
      behavior="padding"
    >
      {/* Dark status bar icons over the light header. */}
      <StatusBar barStyle="dark-content" />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: insets.bottom + 20 },
        ]}
        keyboardShouldPersistTaps="handled"
        bounces={false}
        onLayout={e => {
          const height = e.nativeEvent.layout.height;
          const shrank = viewport.current > 0 && height < viewport.current;
          viewport.current = height;
          if (shrank && focused) {
            // The card's top just below the status bar (the header stays behind it).
            scrollRef.current?.scrollTo({
              y: Math.max(0, cardY.current - insets.top - 12),
              animated: true,
            });
          }
        }}
      >
        {/* Brand header */}
        <View style={[styles.hero, { paddingTop: insets.top + 36 }]}>
          <HeroCircles />
          {/*
            The wordmark as it is (navy and blue): the header is a light tint
            of the app's blue so it reads clearly.
          */}
          <Image
            testID="brand-logo"
            source={LOGO}
            style={styles.logo}
            resizeMode="contain"
            accessibilityRole="image"
            accessibilityLabel="Doctors Booking"
          />
          <Text style={styles.tagline}>
            Book OPD visits and track your token live
          </Text>
        </View>

        {/* Sign-in card */}
        <View
          style={styles.card}
          onLayout={e => {
            cardY.current = e.nativeEvent.layout.y;
          }}
        >
          {setupMobile ? (
            <>
              <Text style={styles.title}>Set your password</Text>
              <Text testID="setup-note" style={styles.subtitle}>
                You need to set a password first. Your clinic registered +91{' '}
                {spaced(setupMobile)}: choose a password ({PASSWORD_MIN} to{' '}
                {PASSWORD_MAX} characters) to sign in.
              </Text>

              <Text style={styles.label}>New password</Text>
              <View
                style={[
                  styles.field,
                  focused === 'newPassword' && styles.fieldFocused,
                ]}
              >
                <Lock
                  size={18}
                  color={
                    focused === 'newPassword' ? colors.primary : colors.muted
                  }
                />
                <TextInput
                  testID="new-password-input"
                  style={styles.input}
                  value={newPassword}
                  onChangeText={text => {
                    setNewPassword(text);
                    setError(null);
                  }}
                  placeholder={`${PASSWORD_MIN} to ${PASSWORD_MAX} characters`}
                  placeholderTextColor={colors.placeholder}
                  secureTextEntry={!showNewPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  maxLength={PASSWORD_MAX}
                  returnKeyType="next"
                  onSubmitEditing={() => confirmRef.current?.focus()}
                  {...focusProps('newPassword')}
                />
                <Pressable
                  testID="toggle-new-password"
                  onPress={() => setShowNewPassword(v => !v)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showNewPassword ? 'Hide password' : 'Show password'
                  }
                >
                  {showNewPassword ? (
                    <EyeOff size={20} color={colors.muted} />
                  ) : (
                    <Eye size={20} color={colors.muted} />
                  )}
                </Pressable>
              </View>

              <Text style={[styles.label, styles.gap]}>Confirm password</Text>
              <View
                style={[
                  styles.field,
                  focused === 'confirmPassword' && styles.fieldFocused,
                ]}
              >
                <Lock
                  size={18}
                  color={
                    focused === 'confirmPassword'
                      ? colors.primary
                      : colors.muted
                  }
                />
                <TextInput
                  testID="confirm-password-input"
                  ref={confirmRef}
                  style={styles.input}
                  value={confirmPassword}
                  onChangeText={text => {
                    setConfirmPassword(text);
                    setError(null);
                  }}
                  placeholder="Type it again"
                  placeholderTextColor={colors.placeholder}
                  secureTextEntry={!showNewPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  maxLength={PASSWORD_MAX}
                  returnKeyType="go"
                  onSubmitEditing={handleSetPassword}
                  {...focusProps('confirmPassword')}
                />
              </View>

              {errorBox}

              <Pressable
                testID="set-password-button"
                style={({ pressed }) => [
                  styles.primaryButton,
                  (pressed || submitting) && styles.pressed,
                ]}
                onPress={handleSetPassword}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityState={{ busy: submitting }}
              >
                {submitting ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>
                    Set password & sign in
                  </Text>
                )}
              </Pressable>

              <View style={styles.footer}>
                <Pressable
                  testID="back-to-sign-in"
                  onPress={backToSignIn}
                  hitSlop={8}
                  accessibilityRole="link"
                >
                  <Text style={styles.link}>Back to sign in</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.title}>Welcome back</Text>
              <Text style={styles.subtitle}>
                Sign in with your mobile number.
              </Text>

              <Text style={styles.label}>Mobile number</Text>
              <View
                style={[
                  styles.field,
                  focused === 'mobile' && styles.fieldFocused,
                ]}
              >
                <Phone
                  size={18}
                  color={focused === 'mobile' ? colors.primary : colors.muted}
                />
                <Text style={styles.prefix}>+91</Text>
                <View style={styles.prefixDivider} />
                <TextInput
                  testID="mobile-input"
                  style={styles.input}
                  value={phone}
                  // Digits only, 10 at most; a pasted "+91 98765 43210" keeps
                  // the 10-digit number.
                  onChangeText={text => {
                    setPhone(mobileInput(text));
                    setError(null);
                  }}
                  placeholder="98XXXXXXXX"
                  placeholderTextColor={colors.placeholder}
                  keyboardType="number-pad"
                  autoCorrect={false}
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  // Room for a pasted number with +91 and spaces; what's kept
                  // is never more than 10 digits.
                  maxLength={15}
                  returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  {...focusProps('mobile')}
                />
              </View>

              <View style={[styles.labelRow, styles.gap]}>
                <Text style={styles.label}>Password</Text>
                <Pressable
                  testID="forgot-password"
                  onPress={() => onForgotPassword(toMobile(phone) ?? undefined)}
                  hitSlop={8}
                  accessibilityRole="link"
                >
                  <Text style={styles.smallLink}>Forgot password?</Text>
                </Pressable>
              </View>
              <View
                style={[
                  styles.field,
                  focused === 'password' && styles.fieldFocused,
                ]}
              >
                <Lock
                  size={18}
                  color={focused === 'password' ? colors.primary : colors.muted}
                />
                <TextInput
                  testID="password-input"
                  ref={passwordRef}
                  style={styles.input}
                  value={password}
                  onChangeText={text => {
                    setPassword(text);
                    setError(null);
                  }}
                  placeholder="Enter your password"
                  placeholderTextColor={colors.placeholder}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={handleSignIn}
                  {...focusProps('password')}
                />
                <Pressable
                  testID="toggle-password"
                  onPress={() => setShowPassword(v => !v)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? 'Hide password' : 'Show password'
                  }
                >
                  {showPassword ? (
                    <EyeOff size={20} color={colors.muted} />
                  ) : (
                    <Eye size={20} color={colors.muted} />
                  )}
                </Pressable>
              </View>

              {errorBox}

              <Pressable
                testID="sign-in-button"
                style={({ pressed }) => [
                  styles.primaryButton,
                  (pressed || submitting) && styles.pressed,
                ]}
                onPress={handleSignIn}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityState={{ busy: submitting }}
              >
                {submitting ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>Sign in</Text>
                )}
              </Pressable>

              <View style={styles.orRow}>
                <View style={styles.orLine} />
                <Text style={styles.orText}>or</Text>
                <View style={styles.orLine} />
              </View>

              <Pressable
                testID="otp-button"
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.pressed,
                ]}
                onPress={onSignInWithOtp}
                accessibilityRole="button"
              >
                <MessageSquareText size={18} color={colors.primary} />
                <Text style={styles.secondaryButtonText}>Sign in with OTP</Text>
              </Pressable>

              <View style={styles.footer}>
                <Text style={styles.footerText}>New patient? </Text>
                <Pressable
                  testID="create-account-link"
                  onPress={onCreateAccount}
                  hitSlop={8}
                  accessibilityRole="link"
                >
                  <Text style={styles.link}>Create account</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>

        <View style={styles.secureRow}>
          <ShieldCheck size={14} color={colors.muted} />
          <Text style={styles.secureText}>
            Your health records stay private and secure.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/**
 * Two soft blue circles over the header. Plain views (not SVG): they size
 * with the header however tall it grows.
 */
function HeroCircles() {
  return (
    <>
      <View style={[styles.circle, styles.circleTop]} />
      <View style={[styles.circle, styles.circleBottom]} />
    </>
  );
}

const FIELD_HEIGHT = 54;
const RADIUS = 14;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1 },

  // Header
  hero: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 64,
    backgroundColor: colors.primarySoft,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
  },
  circle: {
    position: 'absolute',
    // The app's blue, faint.
    backgroundColor: 'rgba(29,79,196,0.06)',
  },
  circleTop: {
    width: 240,
    height: 240,
    borderRadius: 120,
    top: -90,
    right: -70,
  },
  circleBottom: {
    width: 170,
    height: 170,
    borderRadius: 85,
    bottom: -70,
    left: -60,
  },
  logo: { width: 252, height: 252 / LOGO_RATIO },
  tagline: {
    marginTop: 14,
    fontSize: 14,
    color: colors.neutralText,
    textAlign: 'center',
  },

  // Card
  card: {
    marginTop: -40,
    marginHorizontal: 16,
    backgroundColor: colors.surface,
    borderRadius: 24,
    // A fine edge: white on the light header needs more than the shadow.
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 20,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  title: { fontSize: 24, fontWeight: '800', color: colors.navy },
  subtitle: {
    marginTop: 4,
    marginBottom: 20,
    fontSize: 14,
    color: colors.muted,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  gap: { marginTop: 18 },
  label: {
    marginBottom: 8,
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: FIELD_HEIGHT,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: RADIUS,
    paddingHorizontal: 14,
    backgroundColor: colors.background,
  },
  fieldFocused: {
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  prefix: { fontSize: 15, fontWeight: '600', color: colors.text },
  prefixDivider: { width: 1, height: 22, backgroundColor: colors.border },
  input: {
    flex: 1,
    height: '100%',
    paddingVertical: 0,
    fontSize: 15,
    color: colors.text,
  },
  smallLink: {
    marginBottom: 8,
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.alertSoft,
    borderWidth: 1,
    borderColor: colors.alertBorder,
  },
  errorText: { flex: 1, fontSize: 13, color: colors.alertText },

  primaryButton: {
    marginTop: 22,
    height: FIELD_HEIGHT,
    borderRadius: RADIUS,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  primaryButtonText: { color: colors.white, fontSize: 16, fontWeight: '700' },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 16,
  },
  orLine: { flex: 1, height: 1, backgroundColor: colors.border },
  orText: { fontSize: 13, color: colors.muted },
  secondaryButton: {
    height: 52,
    borderRadius: RADIUS,
    borderWidth: 1.5,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.primarySoft,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.primary,
  },
  pressed: { opacity: 0.85 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
  },
  footerText: { fontSize: 14, color: colors.muted },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },

  secureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 20,
    paddingHorizontal: 24,
  },
  secureText: { fontSize: 12, color: colors.muted },
});
