/**
 * @format
 */

import React from 'react';
import { KeyboardAvoidingView } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import LoginScreen from '../src/screens/auth/LoginScreen';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

async function renderLogin(onSignIn = jest.fn()) {
  const onCreateAccount = jest.fn();
  const onForgotPassword = jest.fn();
  const onSignInWithOtp = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <LoginScreen
          onSignIn={onSignIn}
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
  expect(byId('brand-logo')).toBeDefined();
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
  expect(onForgotPassword).toHaveBeenCalledTimes(1);
  await act(() => byId('otp-button').props.onPress());
  expect(onSignInWithOtp).toHaveBeenCalledTimes(1);
});

test('the page moves above the keyboard on Android too (edge-to-edge)', async () => {
  const { renderer } = await renderLogin();
  expect(renderer.root.findByType(KeyboardAvoidingView).props.behavior).toBe(
    'padding',
  );
});
