/**
 * @format
 */

import React from 'react';
import { KeyboardAvoidingView, StyleSheet } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiError } from '../src/api/client';
import LoginScreen from '../src/screens/auth/LoginScreen';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

async function renderLogin(
  onSignIn = jest.fn(),
  onSetFirstPassword: jest.Mock | undefined = jest.fn(),
) {
  const onCreateAccount = jest.fn();
  const onForgotPassword = jest.fn();
  const onSignInWithOtp = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <LoginScreen
          onSignIn={onSignIn}
          onSetFirstPassword={onSetFirstPassword}
          onForgotPassword={onForgotPassword}
          onSignInWithOtp={onSignInWithOtp}
          onCreateAccount={onCreateAccount}
        />
      </SafeAreaProvider>,
    );
  });
  const byId = (id: string) => renderer.root.findAllByProps({ testID: id })[0];
  const text = () => JSON.stringify(renderer.toJSON());
  const act = (fn: () => void) =>
    ReactTestRenderer.act(async () => {
      fn();
    });
  return {
    renderer,
    onSignIn,
    onSetFirstPassword,
    onCreateAccount,
    onForgotPassword,
    onSignInWithOtp,
    byId,
    text,
    act,
  };
}

test('shows the logo and app name, with no role selector or "keep me signed in"', async () => {
  const { text, byId } = await renderLogin();
  // The "DB · Doctors Booking" wordmark from src/assets, with a spoken name.
  expect(byId('brand-logo').props.source.testUri).toMatch(
    /src\/assets\/db_booking_logo_v2\.png$/,
  );
  expect(byId('brand-logo').props.accessibilityLabel).toBe('Doctors Booking');
  // Shown in its own colours: never recoloured.
  expect(
    StyleSheet.flatten(byId('brand-logo').props.style).tintColor,
  ).toBeUndefined();
  expect(text()).toContain('"Doctors Booking"');
  expect(text()).toContain('Welcome back');
  expect(text()).not.toContain('SWAP INFOTECH');
  const withoutBrand = text().replace('Doctors Booking', '');
  expect(withoutBrand).not.toMatch(/Sign in as|Patient|Doctor|Assistant/);
  expect(text()).not.toContain('Keep me signed in');
});

test('"New patient? Create account" opens sign-up', async () => {
  const { onCreateAccount, byId, text, act } = await renderLogin();
  expect(text()).toContain('New patient? ');
  expect(text()).toContain('Create account');
  await act(() => byId('create-account-link').props.onPress());
  expect(onCreateAccount).toHaveBeenCalledTimes(1);
});

test('asks for a mobile number, not an email', async () => {
  const { byId, text } = await renderLogin();
  expect(byId('email-input')).toBeUndefined();
  expect(text()).not.toContain('"Email"');
  expect(text()).toContain('Mobile number');
  expect(text()).toContain('+91');
  expect(byId('mobile-input').props.keyboardType).toBe('number-pad');
});

test('the mobile field takes digits only, 10 at most', async () => {
  const { byId, act } = await renderLogin();
  const typeMobile = (text: string) =>
    act(() => byId('mobile-input').props.onChangeText(text));

  await typeMobile('98765abc-43');
  expect(byId('mobile-input').props.value).toBe('9876543');
  await typeMobile('9797979797979797'); // 16 digits
  expect(byId('mobile-input').props.value).toBe('9797979797');
  await typeMobile('98765432101'); // an 11th digit typed
  expect(byId('mobile-input').props.value).toBe('9876543210');
  // Pasted with the country code or a leading 0: the 10-digit number.
  await typeMobile('+91 98765 43210');
  expect(byId('mobile-input').props.value).toBe('9876543210');
  await typeMobile('09876543210');
  expect(byId('mobile-input').props.value).toBe('9876543210');
});

test('rejects something that is not a mobile number', async () => {
  const { onSignIn, byId, text, act } = await renderLogin();
  await act(() => byId('password-input').props.onChangeText('secret'));
  for (const value of ['sarah@clinic.com', '98765', '1234567890']) {
    await act(() => byId('mobile-input').props.onChangeText(value));
    await act(() => byId('sign-in-button').props.onPress());
    expect(text()).toContain('Enter your 10-digit mobile number.');
  }
  expect(onSignIn).not.toHaveBeenCalled();
});

test('signs in with the 10-digit mobile number and password', async () => {
  const { onSignIn, byId, act } = await renderLogin();
  await act(() => byId('mobile-input').props.onChangeText(' +91 98765-06543 '));
  await act(() => byId('password-input').props.onChangeText('secret'));
  await act(() => byId('sign-in-button').props.onPress());
  expect(onSignIn).toHaveBeenCalledWith('9876506543', 'secret');
});

test('a failed sign-in shows the server’s message in the error box', async () => {
  const onSignIn = jest
    .fn()
    .mockRejectedValue(new Error('Mobile number or password is incorrect.'));
  const { byId, text, act } = await renderLogin(onSignIn);
  expect(byId('login-error')).toBeUndefined();
  await act(() => byId('mobile-input').props.onChangeText('9876506543'));
  await act(() => byId('password-input').props.onChangeText('wrong'));
  await act(() => byId('sign-in-button').props.onPress());
  expect(byId('login-error')).toBeDefined();
  expect(text()).toContain('Mobile number or password is incorrect.');

  // Typing again clears it.
  await act(() => byId('password-input').props.onChangeText('wrong2'));
  expect(byId('login-error')).toBeUndefined();
});

test('the eye shows and hides the password', async () => {
  const { byId, act } = await renderLogin();
  expect(byId('password-input').props.secureTextEntry).toBe(true);
  await act(() => byId('toggle-password').props.onPress());
  expect(byId('password-input').props.secureTextEntry).toBe(false);
});

test('"Forgot password?" and "Sign in with OTP"', async () => {
  const { byId, act, onForgotPassword, onSignInWithOtp } = await renderLogin();
  await act(() => byId('forgot-password').props.onPress());
  expect(onForgotPassword).toHaveBeenLastCalledWith(undefined);
  // A full number typed already goes along, to be filled in there.
  await act(() => byId('mobile-input').props.onChangeText('98765 43210'));
  await act(() => byId('forgot-password').props.onPress());
  expect(onForgotPassword).toHaveBeenLastCalledWith('9876543210');
  await act(() => byId('otp-button').props.onPress());
  expect(onSignInWithOtp).toHaveBeenCalledTimes(1);
});

test('the page moves above the keyboard on Android too (edge-to-edge)', async () => {
  const { renderer } = await renderLogin();
  expect(renderer.root.findByType(KeyboardAvoidingView).props.behavior).toBe(
    'padding',
  );
});

const notSet = () =>
  new ApiError(
    'You need to set a password first. Set one now to sign in.',
    403,
    'PASSWORD_NOT_SET',
  );

test('a number the clinic registered (no password yet) is asked to set one, then signed in', async () => {
  const onSignIn = jest.fn().mockRejectedValue(notSet());
  const { byId, text, act, onSetFirstPassword } = await renderLogin(onSignIn);
  await act(() => byId('mobile-input').props.onChangeText('9876543210'));
  await act(() => byId('password-input').props.onChangeText('whatever'));
  await act(() => byId('sign-in-button').props.onPress());

  // The sign-in form is replaced by "Set your password".
  expect(text()).toContain('Set your password');
  expect(byId('sign-in-button')).toBeUndefined();
  expect(byId('login-error')).toBeUndefined();
  expect(JSON.stringify(byId('setup-note').props.children)).toContain(
    '98765 43210',
  );
  expect(byId('new-password-input').props.secureTextEntry).toBe(true);
  expect(byId('new-password-input').props.maxLength).toBe(16);

  // 5 to 16 characters, typed twice the same.
  await act(() => byId('new-password-input').props.onChangeText('1234'));
  await act(() => byId('set-password-button').props.onPress());
  expect(text()).toContain('Password must be 5 to 16 characters.');
  await act(() => byId('new-password-input').props.onChangeText('ritu1'));
  await act(() => byId('confirm-password-input').props.onChangeText('ritu2'));
  await act(() => byId('set-password-button').props.onPress());
  expect(text()).toContain('Passwords do not match.');
  expect(onSetFirstPassword).not.toHaveBeenCalled();

  // The eye shows both fields.
  await act(() => byId('toggle-new-password').props.onPress());
  expect(byId('new-password-input').props.secureTextEntry).toBe(false);
  expect(byId('confirm-password-input').props.secureTextEntry).toBe(false);

  await act(() => byId('confirm-password-input').props.onChangeText('ritu1'));
  await act(() => byId('set-password-button').props.onPress());
  expect(onSetFirstPassword).toHaveBeenCalledWith('9876543210', 'ritu1');
});

test('setting the password can fail with the server’s message; "Back to sign in" returns', async () => {
  const onSignIn = jest.fn().mockRejectedValue(notSet());
  const onSet = jest
    .fn()
    .mockRejectedValue(
      new Error('This number already has a password. Sign in with it.'),
    );
  const { byId, text, act } = await renderLogin(onSignIn, onSet);
  await act(() => byId('mobile-input').props.onChangeText('9876543210'));
  await act(() => byId('password-input').props.onChangeText('x'));
  await act(() => byId('sign-in-button').props.onPress());
  await act(() => byId('new-password-input').props.onChangeText('ritu12'));
  await act(() => byId('confirm-password-input').props.onChangeText('ritu12'));
  await act(() => byId('set-password-button').props.onPress());
  expect(text()).toContain(
    'This number already has a password. Sign in with it.',
  );

  await act(() => byId('back-to-sign-in').props.onPress());
  expect(text()).toContain('Welcome back');
  expect(byId('mobile-input').props.value).toBe('9876543210');
  expect(byId('password-input').props.value).toBe('');
});
