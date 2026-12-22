import type { Profile } from '@/lib/types';

/** Choices offered by the website's profile page (frontend/src/pages/ProfilePage.jsx). */
export const SPENDING_OPTIONS = ['Less than $500', '$500 - $1,000', '$1,000 - $2,500', '$2,500 - $5,000', '$5,000+', 'Not currently spending'];
export const HEAR_ABOUT_OPTIONS = ['Google Search', 'Facebook / Instagram', 'YouTube', 'Referral', 'Discord', 'Other'];
export const VERTICALS = ['Final Expense', 'Spanish Final Expense', 'ACA', 'Medicare', 'Leads'];

export type ProfileForm = { name: string; bio: string; phone: string; weeklySpend: string; usedInbound: string; verticals: string[]; hearAbout: string };

export function formFrom(profile: Profile | null, fallbackName: string): ProfileForm {
  const o = profile?.onboarding ?? {};
  return {
    name: profile?.fullName || profile?.name || profile?.displayName || fallbackName || '',
    bio: profile?.bio ?? '',
    phone: o.phone ?? '',
    weeklySpend: o.weeklySpend ?? '',
    usedInbound: o.usedInbound ?? '',
    verticals: Array.isArray(o.verticals) ? o.verticals : typeof o.verticals === 'string' && o.verticals ? o.verticals.split(',').map((v) => v.trim()).filter(Boolean) : [],
    hearAbout: o.hearAbout ?? '',
  };
}

export const sameForm = (a: ProfileForm, b: ProfileForm) => JSON.stringify(a) === JSON.stringify(b);

const digitsOf = (value: string) => value.replace(/\D/g, '');

/** The server wants at least 10 digits whenever profile details are saved. */
export const phoneValid = (value: string) => {
  const n = digitsOf(value).length;
  return n >= 10 && n <= 15;
};

/** Stored like the website does: "+" and digits. A bare 10-digit number is taken as US. */
export function phoneToStore(value: string) {
  const digits = digitsOf(value);
  if (value.trim().startsWith('+')) return `+${digits}`;
  return digits.length === 10 ? `+1${digits}` : `+${digits}`;
}

export const bioValid = (value: string) => {
  const n = value.trim().length;
  return n >= 20 && n <= 500;
};

/** Four equal parts, the same checklist as the website. */
export function completeness(form: ProfileForm, hasPhoto: boolean) {
  const items = [
    { label: 'Photo uploaded', done: hasPhoto },
    { label: 'Bio completed', done: bioValid(form.bio) },
    { label: 'Phone valid', done: phoneValid(form.phone) },
    { label: 'Vertical selected', done: form.verticals.length > 0 },
  ];
  return { items, pct: Math.round((items.filter((i) => i.done).length / items.length) * 100) };
}

export function memberSince(value: unknown) {
  if (!value) return '';
  const d = new Date(value as string);
  return Number.isNaN(d.getTime()) ? '' : `Member since ${d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;
}
