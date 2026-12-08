// Indian mobile numbers as typed into the app's mobile fields.

/**
 * What a mobile field keeps: digits only, at most 10. A pasted number with
 * the country code ("+91 98765 43210") or a leading 0 ("098765 43210")
 * keeps just the 10-digit number.
 */
export function mobileInput(text: string): string {
  let digits = text.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

/**
 * What's wrong with a mobile number kept by `mobileInput`, if anything.
 * Indian mobile numbers have 10 digits and start with 6, 7, 8 or 9; the
 * "+91" is shown before the field, so it isn't typed.
 */
export function mobileError(mobile: string): string | undefined {
  if (!mobile) {
    return 'Enter your mobile number.';
  }
  if (!/^[6-9]\d{9}$/.test(mobile)) {
    return 'Enter a valid Indian mobile number: 10 digits starting with 6, 7, 8 or 9 (without +91).';
  }
  return undefined;
}
