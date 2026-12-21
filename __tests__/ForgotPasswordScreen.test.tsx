/**
 * @format
 */

import React from 'react';
import { KeyboardAvoidingView } from 'react-native';
import { ApiError } from '../src/api/client';
import ForgotPasswordScreen from '../src/screens/auth/ForgotPasswordScreen';
import { mount, unmountAll } from '../test-utils/render';

const onReset = jest.fn();
const onBack = jest.fn();

beforeEach(() => {
  onReset.mockReset().mockResolvedValue(undefined);
  onBack.mockReset();
});

afterEach(async () => {
  await unmountAll();
});

const renderForgot = (initialMobile?: string) =>
  mount(
    <ForgotPasswordScreen
      initialMobile={initialMobile}
      onReset={onReset}
      onBack={onBack}
    />,
  );

test('mobile number + new password: checked, saved, then back to sign in', async () => {
  const s = await renderForgot();
  expect(s.allText()).toContain('Forgot password?');
  expect(s.byId('forgot-mobile').props.autoFocus).toBe(true);
  // Just the two fields: no code, no link.
  expect(s.ids(/^forgot-(mobile|new-password)$/)).toEqual([
    'forgot-mobile',
    'forgot-new-password',
  ]);

  await s.press('save-new-password');
  expect(s.textIn('forgot-error')).toBe('Enter your mobile number.');
  await s.type('forgot-mobile', '4545454545');
  await s.press('save-new-password');
  expect(s.textIn('forgot-error')).toContain('valid Indian mobile number');

  // A pasted number with +91 and spaces keeps the 10 digits.
  await s.type('forgot-mobile', '+91 98765 43210');
  expect(s.exists('forgot-error')).toBe(false); // typing clears it
  expect(s.byId('forgot-mobile').props.value).toBe('9876543210');
  await s.press('save-new-password');
  expect(s.textIn('forgot-error')).toBe('Enter a new password.');
  await s.type('forgot-new-password', 'abcd');
  await s.press('save-new-password');
  expect(s.textIn('forgot-error')).toBe('Password must be 5 to 16 characters.');
  expect(onReset).not.toHaveBeenCalled();

  await s.type('forgot-new-password', 'Kavya@27');
  await s.press('save-new-password');
  expect(onReset).toHaveBeenCalledWith('9876543210', 'Kavya@27');

  expect(s.allText()).toContain('Password changed');
  // The number is in bold (its own Text inside the sentence).
  expect(s.textIn('reset-done')).toContain(
    'The password for  has been changed. You have been signed out on your other phones.',
  );
  expect(s.textIn('reset-done')).toContain('\n+91 98765 43210');
  expect(s.exists('forgot-new-password')).toBe(false);

  await s.press('done-sign-in');
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('the password can be shown while typing', async () => {
  const s = await renderForgot();
  expect(s.byId('forgot-new-password').props.secureTextEntry).toBe(true);
  expect(s.byId('forgot-new-password').props.maxLength).toBe(16);
  await s.press('toggle-new-password');
  expect(s.byId('forgot-new-password').props.secureTextEntry).toBe(false);
  await s.press('toggle-new-password');
  expect(s.byId('forgot-new-password').props.secureTextEntry).toBe(true);
});

test('the number from the login screen is filled in; the password field is ready', async () => {
  const s = await renderForgot('9876543210');
  expect(s.byId('forgot-mobile').props.value).toBe('9876543210');
  expect(s.byId('forgot-mobile').props.autoFocus).toBe(false);
  expect(s.byId('forgot-new-password').props.autoFocus).toBe(true);
});

test.each([
  [
    new ApiError(
      'No account is registered with this mobile number',
      404,
      'ACCOUNT_NOT_FOUND',
    ),
    'No account is registered with this mobile number',
  ],
  [
    new ApiError(
      'This account has been deactivated. Contact the hospital admin.',
      403,
      'ACCOUNT_DEACTIVATED',
    ),
    'This account has been deactivated. Contact the hospital admin.',
  ],
  [
    new ApiError(
      'Too many attempts, try again later',
      429,
      'TOO_MANY_REQUESTS',
    ),
    'Too many attempts, try again later',
  ],
])('a server refusal shows and keeps the form %#', async (error, message) => {
  onReset.mockRejectedValue(error);
  const s = await renderForgot('9876543210');
  await s.type('forgot-new-password', 'Kavya@27');
  await s.press('save-new-password');
  expect(s.textIn('forgot-error')).toBe(message);
  expect(s.exists('reset-done')).toBe(false); // still on the form
  expect(s.byId('forgot-new-password').props.value).toBe('Kavya@27');
});

test('back to sign in from the form', async () => {
  const s = await renderForgot();
  await s.press('back-to-sign-in');
  await s.press('forgot-back');
  expect(onBack).toHaveBeenCalledTimes(2);
});

test('the form moves above the keyboard on Android too', async () => {
  const s = await renderForgot();
  expect(
    s.renderer.root.findAllByType(KeyboardAvoidingView)[0].props.behavior,
  ).toBe('padding');
});
