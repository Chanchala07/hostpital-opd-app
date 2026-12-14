/**
 * @format
 */

import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { ApiError } from '../src/api/client';
import CreateAccountScreen from '../src/screens/auth/CreateAccountScreen';
import { mount, pinDate, unmountAll } from '../test-utils/render';

const androidOpen = DateTimePickerAndroid.open as jest.Mock;

beforeEach(() => {
  pinDate(new Date(2026, 10, 18, 10, 35));
  androidOpen.mockReset();
});

afterEach(async () => {
  await unmountAll();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

type Screen = Awaited<ReturnType<typeof mount>>;

/** The date of birth text box (inside DateField, which has the same testID). */
const dobInput = (s: Screen) =>
  s.renderer.root
    .findAllByType(TextInput)
    .find(t => t.props.testID === 'dob-input')!;
/** The date of birth field's text. */
const dobText = (s: Screen) => dobInput(s).props.value;

/** iOS (the test default): the calendar button, turn the wheels, Done. */
async function pickDob(s: Screen, date: Date) {
  await s.press('dob-input-calendar');
  await ReactTestRenderer.act(async () => {
    s.byId('dob-input-picker').props.onChange({ type: 'set' }, date);
  });
  await s.press('dob-input-done');
}

async function renderScreen(onSubmit: jest.Mock = jest.fn()) {
  const props = {
    onSubmit,
    onBack: jest.fn(),
    onSignIn: jest.fn(),
    onOpenTerms: jest.fn(),
    onOpenPrivacy: jest.fn(),
  };
  const screen = await mount(<CreateAccountScreen {...props} />);
  const fill = async ({ agree = true } = {}) => {
    await screen.type('name-input', '  Ritu   Sharma ');
    await screen.type('mobile-input', '+91 98765-43210');
    await pickDob(screen, new Date(1990, 7, 15));
    await screen.press('gender-select'); // the dropdown…
    await screen.press('gender-female'); // …and its "Female" row
    await screen.type('password-input', 'Sunrise@2026');
    if (agree) {
      await screen.press('agree');
    }
  };
  return { ...screen, ...props, fill };
}

test('one step: no "Step 1 of 2" and no OTP, just "Create account"', async () => {
  const { allText, exists, textIn } = await renderScreen();
  const text = allText();
  expect(exists('brand-logo')).toBe(true);
  expect(text).toContain('Doctors Booking');
  // The page's header holds its title and the hint under it.
  expect(textIn('page-header')).toBe(
    'Create your account\nAlready registered at the hospital? Use the same mobile number.',
  );
  expect(text).toContain('Create account');
  expect(text).not.toMatch(/Step|OTP|verify/i);
  for (const label of [
    'Full name',
    'Mobile number',
    'Date of birth',
    'Gender',
    'Create password',
  ]) {
    expect(text).toContain(label);
  }
  // No email on this form.
  expect(text).not.toMatch(/email/i);
  expect(exists('email-input')).toBe(false);
});

test('gender is a dropdown: pick from the list, it shows the choice', async () => {
  const { press, exists, textIn } = await renderScreen();
  expect(textIn('gender-select')).toBe('Select gender');
  expect(exists('gender-male')).toBe(false); // list closed

  await press('gender-select');
  for (const g of ['female', 'male', 'other']) {
    expect(exists(`gender-${g}`)).toBe(true);
  }
  await press('gender-male');
  expect(exists('gender-female')).toBe(false); // closed again
  expect(textIn('gender-select')).toBe('Male');
});

test('shows what is missing and sends nothing', async () => {
  const { press, textIn, onSubmit } = await renderScreen();
  await press('create-account');
  expect(textIn('error-fullName')).toBe('Enter your full name.');
  expect(textIn('error-mobile')).toBe('Enter your mobile number.');
  expect(textIn('error-dob')).toBe('Enter date of birth.');
  expect(textIn('error-gender')).toBe('Choose a gender.');
  expect(textIn('error-password')).toBe('Use at least 5 characters.');
  expect(textIn('error-agreed')).toBe(
    'Please accept the Terms and Privacy Policy.',
  );
  expect(onSubmit).not.toHaveBeenCalled();
});

test('a number that is not an Indian mobile says what is allowed', async () => {
  const { fill, type, press, textIn, onSubmit } = await renderScreen();
  await fill();
  await type('mobile-input', '4545454545');
  await press('create-account');
  expect(textIn('error-mobile')).toBe(
    'Enter a valid Indian mobile number: 10 digits starting with 6, 7, 8 or 9 (without +91).',
  );
  expect(onSubmit).not.toHaveBeenCalled();
});

test('formats the mobile number; the picked date shows as DD/MM/YYYY', async () => {
  const s = await renderScreen();
  await s.fill();
  expect(s.byId('mobile-input').props.value).toBe('9876543210');
  expect(dobText(s)).toBe('15/08/1990');
});

describe('date of birth: typed or picked', () => {
  const TODAY = new Date(2026, 10, 18); // pinned "now", at 00:00
  const MIN = new Date(1900, 0, 1);

  test('typed: digits only, the slashes come by themselves', async () => {
    const s = await renderScreen();
    const field = dobInput(s);
    expect(field.props.keyboardType).toBe('number-pad');
    expect(field.props.placeholder).toBe('DD/MM/YYYY');
    expect(dobText(s)).toBe('');
    await s.type('dob-input', '1');
    expect(dobText(s)).toBe('1');
    await s.type('dob-input', '150');
    expect(dobText(s)).toBe('15/0');
    await s.type('dob-input', '15081990');
    expect(dobText(s)).toBe('15/08/1990');
    // Pasted with other separators or too many digits.
    await s.type('dob-input', '15-08-1990 99');
    expect(dobText(s)).toBe('15/08/1990');
    // Deleting the last digit keeps the rest.
    await s.type('dob-input', '15/08/199');
    expect(dobText(s)).toBe('15/08/199');
  });

  test('the calendar button opens the picker at the typed date', async () => {
    const s = await renderScreen();
    expect(s.exists('dob-input-picker')).toBe(false);
    await s.press('dob-input-calendar');
    expect(s.exists('dob-input-picker')).toBe(true);
    await s.press('dob-input-cancel');

    await s.type('dob-input', '02011985');
    await s.press('dob-input-calendar');
    expect(s.byId('dob-input-picker').props.value).toEqual(
      new Date(1985, 0, 2),
    );
    // A picked date replaces the typed one.
    await ReactTestRenderer.act(async () => {
      s.byId('dob-input-picker').props.onChange(
        { type: 'set' },
        new Date(1990, 7, 15),
      );
    });
    await s.press('dob-input-done');
    expect(dobText(s)).toBe('15/08/1990');
  });

  test('a typed date is checked, and sent like a picked one', async () => {
    const onSubmit = jest.fn();
    const s = await renderScreen(onSubmit);
    await s.fill();
    await s.type('dob-input', '31021990');
    await s.press('create-account');
    expect(s.textIn('error-dob')).toBe('Use DD/MM/YYYY, e.g. 15/08/1987.');
    await s.type('dob-input', '19112026'); // tomorrow
    await s.press('create-account');
    expect(s.textIn('error-dob')).toBe("Date of birth can't be in the future.");
    await s.type('dob-input', '02011985');
    expect(s.exists('error-dob')).toBe(false); // typing clears the error
    await s.press('create-account');
    expect(onSubmit.mock.calls[0][0].dateOfBirth).toBe('1985-01-02');
  });

  test('iOS: wheels in a sheet, no future dates, from 01/01/1900', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const s = await renderScreen();
    await s.press('dob-input-calendar');
    const picker = s.byId('dob-input-picker');
    expect(picker.props.mode).toBe('date');
    expect(picker.props.display).toBe('spinner');
    expect(picker.props.minimumDate).toEqual(MIN);
    expect(picker.props.maximumDate).toEqual(TODAY);
    // Nothing picked yet: it starts 25 years back.
    expect(picker.props.value).toEqual(new Date(2001, 10, 18));

    // Cancel keeps the field empty.
    await ReactTestRenderer.act(async () => {
      picker.props.onChange({ type: 'set' }, new Date(1985, 0, 2));
    });
    await s.press('dob-input-cancel');
    expect(s.exists('dob-input-picker')).toBe(false);
    expect(dobText(s)).toBe('');

    // Done keeps the turned date.
    await pickDob(s, new Date(1985, 0, 2));
    expect(dobText(s)).toBe('02/01/1985');

    // Opening again starts from that date.
    await s.press('dob-input-calendar');
    expect(s.byId('dob-input-picker').props.value).toEqual(
      new Date(1985, 0, 2),
    );
  });

  test('Android: the system dialog with day / month / year wheels', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const s = await renderScreen();
    await s.press('dob-input-calendar');
    expect(s.exists('dob-input-picker')).toBe(false); // no sheet on Android
    expect(androidOpen).toHaveBeenCalledTimes(1);
    const options = androidOpen.mock.calls[0][0];
    expect(options).toMatchObject({
      mode: 'date',
      display: 'spinner',
      minimumDate: MIN,
      maximumDate: TODAY,
      value: new Date(2001, 10, 18),
    });

    // Cancelled: nothing changes.
    await ReactTestRenderer.act(async () => {
      options.onChange({ type: 'dismissed' }, undefined);
    });
    expect(dobText(s)).toBe('');

    // Picked.
    await ReactTestRenderer.act(async () => {
      options.onChange({ type: 'set' }, new Date(1990, 7, 15));
    });
    expect(dobText(s)).toBe('15/08/1990');

    // Opening again starts from the picked date.
    await s.press('dob-input-calendar');
    expect(androidOpen.mock.calls[1][0].value).toEqual(new Date(1990, 7, 15));
  });

  test('"Next" on the mobile number goes on to typing the date', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const s = await renderScreen();
    const focus = dobInput(s).instance.focus as jest.Mock;
    await ReactTestRenderer.act(async () => {
      s.byId('mobile-input').props.onSubmitEditing();
    });
    expect(focus).toHaveBeenCalled();
    expect(androidOpen).not.toHaveBeenCalled(); // the calendar stays shut
  });

  test('a picked date clears the error and is sent as YYYY-MM-DD', async () => {
    const onSubmit = jest.fn();
    const s = await renderScreen(onSubmit);
    await s.press('create-account');
    expect(s.textIn('error-dob')).toBe('Enter date of birth.');
    await pickDob(s, new Date(1990, 7, 15));
    expect(s.exists('error-dob')).toBe(false);

    await s.fill();
    await s.press('create-account');
    expect(onSubmit.mock.calls[0][0].dateOfBirth).toBe('1990-08-15');
  });
});

test('sends the whole account in one go', async () => {
  const { fill, press, onSubmit } = await renderScreen();
  await fill();
  await press('create-account');
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith({
    fullName: 'Ritu Sharma',
    phone: '9876543210',
    dateOfBirth: '1990-08-15',
    gender: 'female',
    password: 'Sunrise@2026',
  });
});

test('the Terms must be accepted; ticking the box clears the error', async () => {
  const { fill, press, exists, textIn, onSubmit } = await renderScreen();
  await fill({ agree: false });
  await press('create-account');
  expect(textIn('error-agreed')).toBe(
    'Please accept the Terms and Privacy Policy.',
  );
  expect(onSubmit).not.toHaveBeenCalled();

  await press('agree');
  expect(exists('error-agreed')).toBe(false);
  await press('create-account');
  expect(onSubmit).toHaveBeenCalledTimes(1);
});

test('the strength meter appears while typing a password', async () => {
  const { type, exists, textIn } = await renderScreen();
  expect(exists('password-strength')).toBe(false);
  await type('password-input', 'abcdefgh');
  expect(textIn('password-strength')).toBe(
    'Medium · add a number and a symbol',
  );
  await type('password-input', 'Abcdef1!');
  expect(textIn('password-strength')).toBe('Strong');
});

test('the password is 5 to 16 characters', async () => {
  const { byId, type, press, textIn } = await renderScreen();
  expect(byId('password-input').props.placeholder).toBe('5 to 16 characters');
  expect(byId('password-input').props.maxLength).toBe(16);
  await type('password-input', 'abcd');
  await press('create-account');
  expect(textIn('error-password')).toBe('Use at least 5 characters.');
});

test('the eye shows and hides the password', async () => {
  const { byId, press } = await renderScreen();
  expect(byId('password-input').props.secureTextEntry).toBe(true);
  await press('toggle-password');
  expect(byId('password-input').props.secureTextEntry).toBe(false);
});

test.each([
  [
    'ACCOUNT_EXISTS',
    'error-mobile',
    'This number already has an account. Sign in instead.',
  ],
  [
    'PHONE_RESERVED',
    'error-mobile',
    'This number belongs to a staff account. Use another number.',
  ],
])('409 %s is shown under its field', async (code, errorId, message) => {
  const onSubmit = jest
    .fn()
    .mockRejectedValue(new ApiError('Server message', 409, code));
  const { fill, press, textIn, exists } = await renderScreen(onSubmit);
  await fill();
  await press('create-account');
  expect(textIn(errorId)).toBe(message);
  expect(exists('form-error')).toBe(false);
});

test("a 409 without a field (PROFILE_TAKEN) shows the server's message", async () => {
  const onSubmit = jest
    .fn()
    .mockRejectedValue(
      new ApiError(
        'This patient is already linked to another account',
        409,
        'PROFILE_TAKEN',
      ),
    );
  const { fill, press, textIn } = await renderScreen(onSubmit);
  await fill();
  await press('create-account');
  expect(textIn('form-error')).toBe(
    'This patient is already linked to another account',
  );
});

test('any other failure is shown above the button, and can be retried', async () => {
  const onSubmit = jest
    .fn()
    .mockRejectedValueOnce(
      new ApiError(
        "Creating an account isn't available yet. Please ask the hospital desk to register you.",
        404,
        'SIGN_UP_UNAVAILABLE',
      ),
    )
    .mockResolvedValueOnce(undefined);
  const { fill, press, textIn, exists } = await renderScreen(onSubmit);
  await fill();
  await press('create-account');
  expect(textIn('form-error')).toMatch(/ask the hospital desk/);

  await press('create-account');
  expect(onSubmit).toHaveBeenCalledTimes(2);
  expect(exists('form-error')).toBe(false);
});

test('back, sign in, Terms and Privacy Policy', async () => {
  const s = await renderScreen();
  await s.press('back');
  expect(s.onBack).toHaveBeenCalledTimes(1);
  await s.press('go-sign-in');
  expect(s.onSignIn).toHaveBeenCalledTimes(1);
  await s.press('terms-link');
  expect(s.onOpenTerms).toHaveBeenCalledTimes(1);
  await s.press('privacy-link');
  expect(s.onOpenPrivacy).toHaveBeenCalledTimes(1);
});

describe('keyboard', () => {
  const act = (fn: () => void) =>
    ReactTestRenderer.act(async () => {
      fn();
    });
  const box = (y: number, height: number) => ({
    nativeEvent: { layout: { x: 0, y, width: 390, height } },
  });

  test('the form shrinks above the keyboard on Android too (edge-to-edge)', async () => {
    const { renderer } = await renderScreen();
    expect(renderer.root.findByType(KeyboardAvoidingView).props.behavior).toBe(
      'padding',
    );
  });

  test('the password field scrolls into view when the keyboard opens', async () => {
    const s = await renderScreen();
    const scroll = s.renderer.root.findByType(ScrollView);
    const scrollTo = scroll.instance.scrollTo as jest.Mock;
    // Full screen, not scrolled; the password field is low on the form.
    await act(() => scroll.props.onLayout(box(0, 800)));
    await act(() => s.byId('field-password').props.onLayout(box(600, 90)));
    scrollTo.mockClear();

    await act(() => s.byId('password-input').props.onFocus());
    expect(scrollTo).not.toHaveBeenCalled(); // still visible

    // The keyboard opens: 420 px are left above it. 600 + 90 + 16 - 420.
    await act(() => scroll.props.onLayout(box(0, 420)));
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 286, animated: true });

    // Typing shows the strength meter: the field grows and stays in view.
    await act(() =>
      scroll.props.onScroll({
        nativeEvent: { contentOffset: { x: 0, y: 286 } },
      }),
    );
    await s.type('password-input', 'abcdefgh');
    await act(() => s.byId('field-password').props.onLayout(box(600, 130)));
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 326, animated: true });

    // Done typing: the keyboard closing doesn't move the form.
    await act(() => s.byId('password-input').props.onBlur());
    scrollTo.mockClear();
    await act(() => scroll.props.onLayout(box(0, 800)));
    expect(scrollTo).not.toHaveBeenCalled();
  });

  test('a field above the visible part scrolls down into view', async () => {
    const s = await renderScreen();
    const scroll = s.renderer.root.findByType(ScrollView);
    const scrollTo = scroll.instance.scrollTo as jest.Mock;
    await act(() => scroll.props.onLayout(box(0, 420)));
    await act(() => s.byId('field-fullName').props.onLayout(box(120, 80)));
    await act(() =>
      scroll.props.onScroll({
        nativeEvent: { contentOffset: { x: 0, y: 400 } },
      }),
    );
    scrollTo.mockClear();
    await act(() => s.byId('name-input').props.onFocus());
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 104, animated: true });
  });
});
