export const TRACK_IDS = ['agent', 'agency', 'join'];

export const TRACK_CARDS = [
  {
    id: 'agent',
    title: "I'm an independent agent",
    description: 'Take live, exclusive inbound calls in your selected verticals.',
    points: ['Calls in your browser', 'Priced up front'],
  },
  {
    id: 'agency',
    title: 'I have more than 5 Agents (Agency)',
    description: 'Apply as an agency admin, then invite and manage your agents.',
    points: ['Team dashboard', 'Invite links'],
  },
];

export const TRACK_LABEL = {
  agent: 'Agent account',
  agency: 'Agency partner',
  join: 'Agency agent',
};

export const CHOOSER_COPY = {
  eyebrow: 'Join CallsFlow',
  title: 'How will you use CallsFlow?',
  highlight: 'CallsFlow',
  subtitle: 'Pick one to get started. You can switch before you finish.',
};

export const STEP_LABEL = {
  agency: 'Agency details',
  invite: 'Invite code',
  account: 'Account',
  profile: 'Profile',
  terms: 'Review & terms',
};

export const STEP_COPY = {
  agency: {
    title: 'Tell us about your agency',
    highlight: 'agency',
    subtitle: 'We review every agency before you can invite agents.',
  },
  invite: {
    title: 'Join your agency',
    highlight: 'agency',
    subtitle: 'Enter the invite code your agency admin shared with you.',
  },
  account: {
    title: 'Create your login',
    highlight: 'login',
    subtitle: 'Use Google or your email. You will sign in with this.',
  },
  profile: {
    title: 'Complete your profile',
    highlight: 'profile',
    subtitle: 'A few details so we can route the right calls to you.',
  },
  terms: {
    title: 'Almost done',
    highlight: 'done',
    subtitle: 'Check your details and accept the terms to finish.',
  },
};

const STEPS_BY_TRACK = {
  agent: ['account', 'profile', 'terms'],
  agency: ['agency', 'account', 'profile', 'terms'],
  join: ['invite', 'account', 'profile', 'terms'],
};

export function stepsForTrack(track, { google = false } = {}) {
  const steps = STEPS_BY_TRACK[track] || STEPS_BY_TRACK.agent;
  return google ? steps.filter((s) => s !== 'account') : steps;
}

export function trackFromPath(pathname) {
  const segment = String(pathname || '').replace(/\/+$/, '').split('/')[2] || '';
  return TRACK_IDS.includes(segment) ? segment : null;
}

export const SPENDING_OPTIONS = [
  'Less than $500',
  '$500 - $1,000',
  '$1,000 - $2,500',
  '$2,500 - $5,000',
  '$5,000+',
  'Not currently spending',
];

export const HEAR_ABOUT_OPTIONS = [
  'Google Search',
  'Facebook / Instagram',
  'YouTube',
  'Referral',
  'Discord',
  'Other',
];

export const VERTICALS = [
  'Final Expense',
  'Spanish Final Expense',
  'ACA',
  'Medicare',
  'Leads',
];

/** DOM ids for focusing the first invalid field. */
export const FIELD_IDS = {
  agencyName: 'signup-agency-name',
  inviteCode: 'signup-invite-code',
  fullName: 'signup-full-name',
  email: 'signup-email',
  password: 'signup-password',
  confirmPassword: 'signup-password-confirm',
  phone: 'signup-phone-local',
  weeklySpend: 'signup-weekly-spend',
  hearAbout: 'signup-hear-about',
  usedInbound: 'signup-inbound-yes',
  verticals: 'signup-vertical-0',
  terms: 'signup-tos-check',
};

/**
 * Returns `{ field: message }` for the given step; empty when valid.
 * `ctx` carries state that is not part of the form (invite lookup, terms).
 */
export function validateStep(step, form, ctx = {}) {
  const errors = {};
  if (step === 'agency') {
    if (!String(form.agencyName || '').trim()) errors.agencyName = 'Enter your agency name';
  }
  if (step === 'invite') {
    const code = String(form.inviteCode || '').trim();
    if (!code) errors.inviteCode = 'Enter your agency invite code';
    else if (ctx.inviteError) errors.inviteCode = ctx.inviteError;
    else if (ctx.inviteChecking || !ctx.inviteName) errors.inviteCode = 'Checking this code, try again in a moment';
  }
  if (step === 'account') {
    if (!String(form.fullName || '').trim()) errors.fullName = 'Required';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(form.email || '').trim())) errors.email = 'Invalid email';
    if (String(form.password || '').length < 6) errors.password = '6+ characters';
    else if (form.password !== form.confirmPassword) errors.confirmPassword = "Doesn't match";
  }
  if (step === 'profile') {
    if (String(form.phone || '').replace(/\D/g, '').length < 10) {
      errors.phone = 'Enter at least 10 digits';
    }
    if (!form.weeklySpend) errors.weeklySpend = 'Required';
    if (!form.hearAbout) errors.hearAbout = 'Required';
    if (!form.usedInbound) errors.usedInbound = 'Pick one';
    if (!form.verticals) errors.verticals = 'Pick one';
  }
  if (step === 'terms') {
    if (!ctx.termsAccepted) errors.terms = 'Accept the Terms of Service to continue';
  }
  return errors;
}

/** Firebase signup errors that belong to a field on the Account step. */
export const FIREBASE_FIELD_ERRORS = {
  'auth/email-already-in-use': ['email', 'Already registered'],
  'auth/invalid-email': ['email', 'Invalid email'],
  'auth/weak-password': ['password', '6+ characters'],
};
