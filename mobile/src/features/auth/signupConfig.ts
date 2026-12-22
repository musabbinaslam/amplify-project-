/**
 * Sign-up options and rules. Same values and checks as the website
 * (frontend/src/components/auth/signup/signupConfig.js) so both produce the same profile.
 */

export type Track = 'agent' | 'agency' | 'join';

export const SPENDING_OPTIONS = ['Less than $500', '$500 - $1,000', '$1,000 - $2,500', '$2,500 - $5,000', '$5,000+', 'Not currently spending'] as const;

export const HEAR_ABOUT_OPTIONS = ['Google Search', 'Facebook / Instagram', 'YouTube', 'Referral', 'Discord', 'Other'] as const;

export const VERTICALS = ['Final Expense', 'Spanish Final Expense', 'ACA', 'Medicare', 'Leads'] as const;

export const USED_INBOUND_OPTIONS = ['Yes', 'No'] as const;

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Invite codes look like AGENCY-XXXXXX; the server is only asked once the code is this long. */
export const INVITE_CODE_MIN = 8;

export type Errors<K extends string> = Partial<Record<K, string>>;

export function validateAccount(v: { fullName: string; email: string; password: string; confirmPassword: string }) {
  const errors: Errors<'fullName' | 'email' | 'password' | 'confirmPassword'> = {};
  if (!v.fullName.trim()) errors.fullName = 'Enter your first and last name.';
  if (!EMAIL_RE.test(v.email.trim())) errors.email = 'Enter a valid email address.';
  if (v.password.length < 6) errors.password = 'Use at least 6 characters.';
  else if (v.password !== v.confirmPassword) errors.confirmPassword = 'The passwords don’t match.';
  return errors;
}

export function validateProfile(v: { phone: string; weeklySpend: string; hearAbout: string; usedInbound: string; verticals: string[] }) {
  const errors: Errors<'phone' | 'weeklySpend' | 'hearAbout' | 'usedInbound' | 'verticals'> = {};
  if (v.phone.replace(/\D/g, '').length < 10) errors.phone = 'Enter at least 10 digits.';
  if (!v.weeklySpend) errors.weeklySpend = 'Choose an option.';
  if (!v.hearAbout) errors.hearAbout = 'Choose an option.';
  if (!v.usedInbound) errors.usedInbound = 'Pick one.';
  if (v.verticals.length === 0) errors.verticals = 'Pick at least one.';
  return errors;
}

/** Firebase sign-up errors that belong to one field on the account step. */
export const ACCOUNT_FIELD_ERRORS: Record<string, ['email' | 'password', string]> = {
  'auth/email-already-in-use': ['email', 'An account with this email already exists. Sign in instead.'],
  'auth/invalid-email': ['email', 'Enter a valid email address.'],
  'auth/weak-password': ['password', 'Use at least 6 characters.'],
};

export const accountLabel = (track: Track, agencyName?: string) =>
  track === 'agency' ? 'Agency admin (reviewed before approval)' : track === 'join' ? `Agent at ${agencyName || 'your agency'}` : 'Independent agent';
