// "Forgot password?" from the login screen: the mobile number you sign in
// with and a new password. The server sets it straight away (no code or
// link), signs the account out on its other phones and tells them; then
// back to sign in with the new password.

import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  CircleAlert,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Phone,
  ShieldCheck,
} from 'lucide-react-native';
import { RESET_PASSWORD_MAX, RESET_PASSWORD_MIN } from '../../api/auth';
import { colors } from '../../theme/colors';
import { userMessage } from '../../utils/errors';
import { mobileError, mobileInput } from '../../utils/phone';

type Props = {
  /** The number already typed on the login screen, if any. */
  initialMobile?: string;
  /** Sets the new password. Throw to show the error. */
  onReset: (mobile: string, password: string) => Promise<unknown>;
  /** Back to the login screen. */
  onBack: () => void;
};

type Field = 'mobile' | 'password';

/** "9876543210" → "98765 43210" */
const spaced = (mobile: string) => `${mobile.slice(0, 5)} ${mobile.slice(5)}`;

export default function ForgotPasswordScreen({
  initialMobile,
  onReset,
  onBack,
}: Props) {
  const insets = useSafeAreaInsets();
  const passwordRef = useRef<TextInputInstance>(null);
  const [phone, setPhone] = useState(() => mobileInput(initialMobile ?? ''));
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focused, setFocused] = useState<Field | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** The number whose password was changed: the "done" step. */
  const [doneFor, setDoneFor] = useState<string | null>(null);

  const focusProps = (field: Field) => ({
    onFocus: () => setFocused(field),
    onBlur: () => setFocused(current => (current === field ? null : current)),
  });

  const save = async () => {
    if (saving) {
      return;
    }
    const problem =
      mobileError(phone) ??
      (!password
        ? 'Enter a new password.'
        : password.length < RESET_PASSWORD_MIN ||
          password.length > RESET_PASSWORD_MAX
        ? `Password must be ${RESET_PASSWORD_MIN} to ${RESET_PASSWORD_MAX} characters.`
        : null);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onReset(phone, password);
      setDoneFor(phone);
      setPassword('');
    } catch (e) {
      setError(
        userMessage(e, 'Could not change the password. Please try again.'),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      // Edge-to-edge Android doesn't resize the window for the keyboard.
      behavior="padding"
    >
      <StatusBar barStyle="dark-content" />
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: insets.bottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        {/* Header */}
        <View style={[styles.hero, { paddingTop: insets.top + 12 }]}>
          <View style={[styles.circle, styles.circleTop]} />
          <View style={[styles.circle, styles.circleBottom]} />
          <Pressable
            testID="forgot-back"
            onPress={onBack}
            hitSlop={8}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Back to sign in"
          >
            <ArrowLeft size={20} color={colors.navy} />
          </Pressable>
          <View style={styles.iconTile}>
            {doneFor ? (
              <ShieldCheck size={30} color={colors.success} />
            ) : (
              <KeyRound size={30} color={colors.primary} />
            )}
          </View>
          <Text style={styles.heroTitle}>
            {doneFor ? 'Password changed' : 'Forgot password?'}
          </Text>
          <Text style={styles.heroText}>
            {doneFor
              ? 'Sign in with your new password.'
              : 'Set a new one with your mobile number.'}
          </Text>
        </View>

        <View style={styles.card}>
          {doneFor ? (
            <View testID="reset-done">
              <Text style={styles.doneText}>
                {'The password for '}
                <Text style={styles.strong}>{`+91 ${spaced(doneFor)}`}</Text>
                {
                  ' has been changed. You have been signed out on your other phones.'
                }
              </Text>
              <Pressable
                testID="done-sign-in"
                onPress={onBack}
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
              >
                <Text style={styles.primaryButtonText}>Sign in</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <Text style={styles.cardText}>
                Enter the mobile number you sign in with and choose a new
                password.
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
                  testID="forgot-mobile"
                  style={styles.input}
                  value={phone}
                  // Digits only, 10 at most; a pasted "+91 98765 43210"
                  // keeps the 10-digit number.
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
                  maxLength={15}
                  autoFocus={!initialMobile}
                  returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  {...focusProps('mobile')}
                />
              </View>

              <Text style={[styles.label, styles.gap]}>New password</Text>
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
                  ref={passwordRef}
                  testID="forgot-new-password"
                  style={styles.input}
                  value={password}
                  onChangeText={text => {
                    setPassword(text);
                    setError(null);
                  }}
                  placeholder={`${RESET_PASSWORD_MIN} to ${RESET_PASSWORD_MAX} characters`}
                  placeholderTextColor={colors.placeholder}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  maxLength={RESET_PASSWORD_MAX}
                  autoFocus={!!initialMobile}
                  returnKeyType="done"
                  onSubmitEditing={save}
                  {...focusProps('password')}
                />
                <Pressable
                  testID="toggle-new-password"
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

              {error ? (
                <View
                  testID="forgot-error"
                  style={styles.errorBox}
                  accessibilityLiveRegion="polite"
                >
                  <CircleAlert size={16} color={colors.error} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}

              <Pressable
                testID="save-new-password"
                onPress={save}
                disabled={saving}
                style={({ pressed }) => [
                  styles.primaryButton,
                  (pressed || saving) && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityState={{ disabled: saving, busy: saving }}
              >
                {saving ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.primaryButtonText}>Set new password</Text>
                )}
              </Pressable>

              <View style={styles.footer}>
                <Text style={styles.footerText}>Remembered it? </Text>
                <Pressable
                  testID="back-to-sign-in"
                  onPress={onBack}
                  hitSlop={8}
                  accessibilityRole="link"
                >
                  <Text style={styles.link}>Sign in</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const FIELD_HEIGHT = 54;
const RADIUS = 14;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { flexGrow: 1 },
  pressed: { opacity: 0.85 },

  // Header: the login screen's light blue
  hero: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 60,
    backgroundColor: colors.primarySoft,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
  },
  circle: {
    position: 'absolute',
    backgroundColor: 'rgba(29,79,196,0.06)',
  },
  circleTop: {
    width: 220,
    height: 220,
    borderRadius: 110,
    top: -80,
    right: -70,
  },
  circleBottom: {
    width: 150,
    height: 150,
    borderRadius: 75,
    bottom: -60,
    left: -50,
  },
  back: {
    alignSelf: 'flex-start',
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  iconTile: {
    marginTop: 8,
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    shadowColor: colors.primaryDeep,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  heroTitle: {
    marginTop: 16,
    fontSize: 24,
    fontWeight: '800',
    color: colors.navy,
    textAlign: 'center',
  },
  heroText: {
    marginTop: 6,
    fontSize: 14,
    color: colors.neutralText,
    textAlign: 'center',
  },

  // Card
  card: {
    marginTop: -36,
    marginHorizontal: 16,
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 20,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  cardText: { marginBottom: 18, fontSize: 14, color: colors.muted },
  label: {
    marginBottom: 8,
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  gap: { marginTop: 16 },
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
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
  },
  footerText: { fontSize: 14, color: colors.muted },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },

  // Done
  doneText: { fontSize: 15, lineHeight: 22, color: colors.text },
  strong: { fontWeight: '700', color: colors.navy },
});
