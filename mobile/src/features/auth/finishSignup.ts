import { api, errorMessage } from '@/lib/api';
import { TOS_VERSION } from '@/lib/config';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { buildInternationalPhone } from './countries';
import type { SignupForm } from './signupStore';

/**
 * Saves the profile step. Same request the website sends at sign-up
 * (PATCH /api/users/me with the name fields and the `onboarding` answers);
 * `completedAt` is what marks the account as onboarded.
 */
export async function saveOnboarding(form: SignupForm) {
  const { user, profile, patchProfile } = useAuth.getState();
  const name = (form.fullName || user?.name || '').trim();
  const email = user?.email || form.email.trim();
  await patchProfile({
    ...(name ? { fullName: name, name, displayName: name } : {}),
    ...(email ? { email } : {}),
    onboarding: {
      ...(profile?.onboarding ?? {}),
      phone: buildInternationalPhone(form.phoneCountry, form.phone),
      weeklySpend: form.weeklySpend,
      usedInbound: form.usedInbound,
      // The website stores one vertical as text; several are sent comma-separated, which the server splits.
      verticals: form.verticals.join(', '),
      hearAbout: form.hearAbout,
      completedAt: profile?.onboarding?.completedAt ?? new Date().toISOString(),
    },
  });
}

/** Referral, agency invite and agency application: the website runs these right after the account is ready. */
async function runTrackSteps(form: SignupForm) {
  if (form.refCode && form.track !== 'agency') {
    try {
      await api('/api/referrals/claim', { method: 'POST', body: { code: form.refCode } });
      toast.success('Referral code applied.');
    } catch {
      // An invalid or already used code must not block sign-up.
    }
  }
  try {
    if (form.track === 'join') {
      const joined = await api<{ agencyName?: string }>('/api/agency-invites/claim', { method: 'POST', body: { code: form.inviteCode.trim().toUpperCase() } });
      toast.success(`Joined ${joined?.agencyName || form.inviteName || 'your agency'}.`);
    }
    if (form.track === 'agency') {
      const website = form.agencyWebsite.trim();
      await api('/api/agency/register', { method: 'POST', body: { name: form.agencyName.trim(), ...(website ? { website } : {}) } });
      toast.success('Agency application sent. We’ll review it before you can invite agents.');
    }
  } catch (err) {
    toast.error(`Your account is ready, but the agency step failed (${errorMessage(err, 'unknown error')}). You can finish it from your profile on callsflow.io.`);
  }
}

/** Records that the user accepted the current terms. */
export async function acceptTerms() {
  await api('/api/users/accept-terms', { method: 'POST', body: { version: TOS_VERSION } });
  // The server has it now. Reflect that at once, as the website does, so the
  // terms gate opens even if reloading the profile fails right after.
  const { profile } = useAuth.getState();
  if (profile) useAuth.setState({ profile: { ...profile, acceptedTermsVersion: TOS_VERSION } });
}

/** Last sign-up step: record the accepted terms, then run the steps that depend on the chosen account type. */
export async function completeSignup(form: SignupForm) {
  await acceptTerms();
  await runTrackSteps(form);
  // Sends the welcome email once and tells the team about the sign-up. Never blocks the user.
  void api('/api/users/me/welcome-email', { method: 'POST' }).catch(() => {});
  await useAuth.getState().refreshProfile();
}
