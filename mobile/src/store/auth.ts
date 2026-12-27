import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { DEMO, TOS_VERSION } from '@/lib/config';
import { getFirebaseAuth } from '@/lib/firebase';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import type { Profile, Role } from '@/lib/types';
import { demoProfile, demoUser } from '@/demo/session';

export type SessionUser = {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
  hasPassword: boolean;
  hasGoogle: boolean;
};

type AuthState = {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: SessionUser | null;
  profile: Profile | null;
  /** Set when the profile could not be loaded; the app then treats the user as a plain agent. */
  profileError: string | null;
  /** Problem that stops sign-in from working at all (missing config). */
  fatal: string | null;
  init: () => () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<void>;
  /** mode "login" refuses Google accounts that have never signed up, like the website. */
  signInWithGoogle: (idToken: string, mode: 'login' | 'signup') => Promise<{ isNewUser: boolean }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<Profile | null>;
  patchProfile: (body: Partial<Profile> & Record<string, unknown>) => Promise<Profile>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
};

const toSessionUser = (u: User): SessionUser => ({
  uid: u.uid,
  email: u.email ?? '',
  name: u.displayName ?? '',
  emailVerified: u.emailVerified,
  hasPassword: u.providerData.some((p) => p.providerId === 'password'),
  hasGoogle: u.providerData.some((p) => p.providerId === 'google.com'),
});

const DEMO_SIGNED_OUT_KEY = 'callsflow:demo-signed-out';

async function demoSignIn(set: (partial: Partial<AuthState>) => void) {
  await AsyncStorage.removeItem(DEMO_SIGNED_OUT_KEY).catch(() => {});
  set({ status: 'signedIn', user: demoUser, profile: demoProfile });
}

export const useAuth = create<AuthState>((set, get) => ({
  status: 'loading',
  user: null,
  profile: null,
  profileError: null,
  fatal: null,

  init: () => {
    if (DEMO) {
      // Sample data: signing out and back in works, with no real account behind it.
      AsyncStorage.getItem(DEMO_SIGNED_OUT_KEY)
        .catch(() => null)
        .then((flag) => set(flag === '1' ? { status: 'signedOut', user: null, profile: null } : { status: 'signedIn', user: demoUser, profile: demoProfile }));
      return () => {};
    }
    let unsubscribe = () => {};
    let cancelled = false;
    getFirebaseAuth()
      .then((auth) => {
        if (cancelled) return;
        unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
          if (!fbUser) {
            queryClient.clear();
            set({ status: 'signedOut', user: null, profile: null, profileError: null });
            return;
          }
          set({ user: toSessionUser(fbUser) });
          await get().refreshProfile();
          // The account may have been signed out (or removed) while its profile was loading.
          if (auth.currentUser?.uid !== fbUser.uid) return;
          set({ status: 'signedIn' });
        });
      })
      .catch((err: Error) => set({ status: 'signedOut', fatal: err.message }));
    return () => {
      cancelled = true;
      unsubscribe();
    };
  },

  signIn: async (email, password) => {
    if (DEMO) return demoSignIn(set);
    const auth = await getFirebaseAuth();
    await signInWithEmailAndPassword(auth, email.trim(), password);
  },

  signUp: async (email, password, fullName) => {
    if (DEMO) return demoSignIn(set);
    const auth = await getFirebaseAuth();
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: fullName.trim() });
    set({ user: toSessionUser(cred.user) });
    sendEmailVerification(cred.user).catch(() => {});
  },

  signInWithGoogle: async (idToken, mode) => {
    if (DEMO) {
      await demoSignIn(set);
      return { isNewUser: false };
    }
    const auth = await getFirebaseAuth();
    const result = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
    const isNewUser = Boolean(getAdditionalUserInfo(result)?.isNewUser);
    if (isNewUser && mode === 'login') {
      await result.user.delete().catch(() => {});
      await firebaseSignOut(auth).catch(() => {});
      throw Object.assign(new Error('No account yet'), { code: 'auth/no-account-yet' });
    }
    return { isNewUser };
  },

  signOut: async () => {
    if (DEMO) {
      await AsyncStorage.setItem(DEMO_SIGNED_OUT_KEY, '1').catch(() => {});
      queryClient.clear();
      set({ status: 'signedOut', user: null, profile: null });
      return;
    }
    const auth = await getFirebaseAuth();
    await firebaseSignOut(auth);
  },

  refreshProfile: async () => {
    try {
      const profile = await api<Profile>('/api/users/me');
      set({ profile, profileError: null });
      return profile;
    } catch (err) {
      set({ profileError: (err as Error).message, profile: get().profile });
      return get().profile;
    }
  },

  patchProfile: async (body) => {
    const saved = await api<Profile>('/api/users/me', { method: 'PATCH', body });
    // PATCH returns the doc without derived fields, so keep those from the last full load.
    const merged = { ...get().profile, ...saved } as Profile;
    set({ profile: merged });
    return merged;
  },

  sendPasswordReset: async (email) => {
    const out = await api<{ ok: boolean; fallbackClientReset?: boolean }>('/api/public/auth/forgot-password', {
      method: 'POST',
      body: { email: email.trim() },
      anonymous: true,
    });
    if (out?.fallbackClientReset) {
      const auth = await getFirebaseAuth();
      try {
        await sendPasswordResetEmail(auth, email.trim());
      } catch (err) {
        // Same confirmation whether or not the address has an account.
        if ((err as { code?: string })?.code !== 'auth/user-not-found') throw err;
      }
    }
  },

  resendVerification: async () => {
    const auth = await getFirebaseAuth();
    if (auth.currentUser) await sendEmailVerification(auth.currentUser);
  },
}));

// ── Derived state ───────────────────────────────────────────────────────────

const STAFF: Role[] = ['admin', 'qa', 'manager', 'support'];

export const roleOf = (profile: Profile | null): Role => profile?.role ?? 'agent';
export const isAdmin = (profile: Profile | null) => roleOf(profile) === 'admin';
export const isSupport = (profile: Profile | null) => roleOf(profile) === 'support';
export const canUseAdminApp = (profile: Profile | null) => isAdmin(profile) || isSupport(profile);

/** Same rule as the website: any sign of a finished signup counts. */
export function onboardingCompleted(profile: Profile | null) {
  if (!profile) return true; // profile failed to load: do not trap the user in signup
  return (
    roleOf(profile) !== 'agent' ||
    Boolean(profile.onboarding?.completedAt) ||
    Boolean(profile.acceptedTermsVersion) ||
    (profile.personaStatus ?? 'unverified') !== 'unverified' ||
    (profile.licensedStates?.length ?? 0) > 0
  );
}

export const needsTerms = (profile: Profile | null) => Boolean(profile) && profile!.acceptedTermsVersion !== TOS_VERSION;

export const personaVerified = (profile: Profile | null) => profile?.personaStatus === 'verified';

/** Agency members cannot take calls until their agency is active. Staff are exempt. */
export function agencyGate(profile: Profile | null): null | { status: 'pending' | 'rejected' | 'suspended'; message: string } {
  if (!profile?.agencyId || STAFF.includes(roleOf(profile))) return null;
  const status = profile.agencyStatus;
  if (status === 'active') return null;
  const name = profile.agencyName || 'Your agency';
  if (status === 'suspended') return { status, message: `${name} is suspended. Contact support to restore access.` };
  if (status === 'rejected') return { status, message: profile.agencyRejectReason ? `${name} was not approved: ${profile.agencyRejectReason}` : `${name} was not approved.` };
  return { status: 'pending', message: `${name} is waiting for approval. You can take calls once it is approved.` };
}

export const displayName = (user: SessionUser | null, profile: Profile | null) =>
  profile?.fullName || profile?.name || profile?.displayName || user?.name || user?.email?.split('@')[0] || 'Agent';
