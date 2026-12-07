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
