/**
 * @format
 */

import {
  EMPTY_ACCOUNT,
  mobileInput,
  passwordStrength,
  toSignUp,
  validateCreateAccount,
  type CreateAccountForm,
} from '../src/screens/auth/createAccountForm';

const TODAY = new Date(2026, 10, 18, 10, 35);

const VALID: CreateAccountForm = {
  fullName: 'Ritu Sharma',
  mobile: '9876543210',
  dob: '15/08/1990',
  gender: 'female',
  password: 'Sunrise@2026',
  agreed: true,
};

test.each([
  ['', 0, ''],
  ['abcd', 1, 'Weak · use at least 5 characters'],
  ['abcde', 2, 'Medium · add a number and a symbol'],
  ['abcdefgh', 2, 'Medium · add a number and a symbol'],
  ['abcdefg1', 2, 'Medium · add a symbol and a capital letter'],
  ['Abcdefg1', 3, 'Good · add a symbol'],
  ['abcdef1!', 3, 'Good · add a capital letter'],
  ['Abcdef1!', 4, 'Strong'],
])('password strength of "%s"', (password, score, label) => {
  expect(passwordStrength(password)).toEqual({ score, label });
});

test.each([
  ['9876543210', '9876543210'],
  ['98765 43210', '9876543210'],
  ['+91 98765-43210', '9876543210'],
  ['919876543210', '9876543210'],
  ['98765432109', '9876543210'],
  ['09876543210', '9876543210'],
  ['98a76', '9876'],
  // A number that starts with 91 keeps its digits when one too many is typed.
  ['91234567890', '9123456789'],
])('mobile number "%s" → "%s"', (typed, kept) => {
  expect(mobileInput(typed)).toBe(kept);
});

const INVALID_MOBILE =
  'Enter a valid Indian mobile number: 10 digits starting with 6, 7, 8 or 9 (without +91).';

test.each([
  ['', 'Enter your mobile number.'],
  ['4545454545', INVALID_MOBILE], // starts with 0–5
  ['0987654321', INVALID_MOBILE],
  ['98765', INVALID_MOBILE], // too short
  ['9876543210', undefined],
  ['6000000001', undefined],
])('mobile number "%s": %s', (mobile, error) => {
  expect(validateCreateAccount({ ...VALID, mobile }, TODAY).mobile).toBe(
    error,
  );
});

test('a complete form has no errors', () => {
  expect(validateCreateAccount(VALID, TODAY)).toEqual({});
});

test('an empty form lists every field', () => {
  expect(validateCreateAccount(EMPTY_ACCOUNT, TODAY)).toEqual({
    fullName: 'Enter your full name.',
    mobile: 'Enter your mobile number.',
    dob: 'Enter date of birth.',
    gender: 'Choose a gender.',
    password: 'Use at least 5 characters.',
    agreed: 'Please accept the Terms and Privacy Policy.',
  });
});

test('checks the date of birth, mobile and password length', () => {
  const errors = validateCreateAccount(
    {
      ...VALID,
      dob: '19/11/2026',
      mobile: '1234567890',
      password: 'x'.repeat(17),
    },
    TODAY,
  );
  expect(errors).toEqual({
    dob: "Date of birth can't be in the future.",
    mobile: INVALID_MOBILE,
    password: 'Use 16 characters or fewer.',
  });
  expect(validateCreateAccount({ ...VALID, dob: '31/02/1990' }, TODAY)).toEqual(
    { dob: 'Use DD/MM/YYYY, e.g. 15/08/1987.' },
  );
});

test('what the server gets (no email)', () => {
  expect(toSignUp({ ...VALID, fullName: '  Ritu   Sharma ' })).toEqual({
    fullName: 'Ritu Sharma',
    phone: '9876543210',
    dateOfBirth: '1990-08-15',
    gender: 'female',
    password: 'Sunrise@2026',
  });
});
