// A doctor's years of experience (optional): whole years from 0 to 70, the
// same at every clinic.

export const MAX_EXPERIENCE_YEARS = 70;

/** What the field keeps while typing: digits only, at most two. */
export const experienceInput = (text: string) =>
  text.replace(/\D/g, '').slice(0, 2);

export const experienceError = (text: string) =>
  text && Number(text) > MAX_EXPERIENCE_YEARS
    ? `Experience must be at most ${MAX_EXPERIENCE_YEARS} years`
    : undefined;

/** The field's text for a saved value ("" = none)… */
export const experienceText = (years: number | null | undefined) =>
  years == null ? '' : String(years);

/** …and the value to send for the field's text. */
export const experienceValue = (text: string) =>
  text === '' ? null : Number(text);

/** "1 year", "12 years"; null when not given. */
export const experienceLabel = (years: number | null | undefined) =>
  years == null ? null : `${years} ${years === 1 ? 'year' : 'years'}`;
