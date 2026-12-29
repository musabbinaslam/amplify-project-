import { create } from 'zustand';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  updateProfile,
  updateEmail,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  deleteUser,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  sendEmailVerification,
  getAdditionalUserInfo,
} from 'firebase/auth';
import * as Sentry from '@sentry/react';
import { auth, googleProvider, initFirebase } from '../config/firebase';
import { getApiBaseUrl } from '../config/apiBase';
import { getProfile, saveProfile, sendWelcomeEmail } from '../services/profileService';
import { normalizeAgencyRole } from '../utils/authRoles';
import { useThemeStore } from './themeStore';

const mapFirebaseUser = (firebaseUser) => {
  const providers = Array.isArray(firebaseUser.providerData)
    ? firebaseUser.providerData.map((p) => p?.providerId).filter(Boolean)
    : [];
  return {
    uid: firebaseUser.uid,
    name: firebaseUser.displayName || firebaseUser.email?.split('@')[0],
    email: firebaseUser.email,
    avatar: firebaseUser.photoURL,
    authProvider: providers[0] || 'password',
    hasPasswordProvider: providers.includes('password'),
    hasGoogleProvider: providers.includes('google.com'),
  };
};

function isProfileOnboarded(profile, role) {
  if (!profile) return false;
  if (role && role !== 'agent') return true;
  if (profile?.onboarding?.completedAt) return true;
  if (profile?.acceptedTermsVersion) return true;
  if (profile?.personaStatus && profile.personaStatus !== 'unverified') return true;
  if (Array.isArray(profile?.licensedStates) && profile.licensedStates.length > 0) return true;
  return false;
}

async function loadUserRole(uid) {
  try {
    const profile = await getProfile(uid);
    if (profile?.brandColor) {
      try { useThemeStore.getState().hydrateFromProfile(profile.brandColor); } catch { /* ignore */ }
    }
    const r = profile?.role;
    const role = r === 'admin' ? 'admin'
      : r === 'qa' ? 'qa'
        : r === 'agency_admin' ? 'agency_admin'
          : r === 'agency_agent' ? 'agency_agent'
            : r === 'manager' ? 'manager'
              : r === 'support' ? 'support'
                : 'agent';
    return {
      role,
      agencyRole: normalizeAgencyRole(profile),
      agencyId: profile?.agencyId || null,
      agencyStatus: profile?.agencyStatus || null,
      agencyName: profile?.agencyName || null,
      agencyRejectReason: profile?.agencyRejectReason || null,
      flagged: profile?.flagged === true,
      flagReason: profile?.flagReason || null,
      acceptedTermsVersion: profile?.acceptedTermsVersion || null,
      personaStatus: profile?.personaStatus || 'unverified',
      onboardingCompleted: isProfileOnboarded(profile, role),
    };
  } catch {
    const current = useAuthStore.getState().user;
    if (current?.uid === uid && current.role) {
      return {
        role: current.role,
        agencyRole: current.agencyRole,
        agencyId: current.agencyId,
        agencyStatus: current.agencyStatus,
        agencyName: current.agencyName,
        agencyRejectReason: current.agencyRejectReason,
        flagged: current.flagged,
        flagReason: current.flagReason,
        acceptedTermsVersion: current.acceptedTermsVersion,
        personaStatus: current.personaStatus,
        onboardingCompleted: current.onboardingCompleted,
      };
    }
    return {
      role: 'agent',
      agencyRole: null,
      agencyId: null,
      agencyStatus: null,
      agencyName: null,
      agencyRejectReason: null,
      flagged: false,
      flagReason: null,
      acceptedTermsVersion: null,
      personaStatus: 'unverified',
      // Do not trap existing users in onboarding if profile fetch transiently fails
      onboardingCompleted: true,
    };
  }
}

const useAuthStore = create((set, get) => {
  const startSessionMaintenance = (firebaseUser) => {
    const prevInterval = get()._tokenRefreshInterval;
    if (prevInterval) clearInterval(prevInterval);

    if (!firebaseUser) {
      Sentry.setUser(null);
      set({ _tokenRefreshInterval: null });
      return null;
    }

    // Proactively refresh the Firebase token every 15 minutes
    // to guarantee agents never hit the 1-hour expiration while online.
    const intervalId = setInterval(async () => {
      const currentUser = auth.currentUser;
      if (currentUser) {
        try {
          const freshToken = await currentUser.getIdToken(true);
          set({ token: freshToken });
        } catch (err) {
          console.warn('[Auth] Background token refresh failed:', err);
        }
      }
    }, 15 * 60 * 1000);

    Sentry.setUser({ id: firebaseUser.uid, email: firebaseUser.email });
    set({ _tokenRefreshInterval: intervalId });
    return intervalId;
  };

  return {
    user: null,
    token: null,
    loading: true,
    googleLoginValidationInProgress: false,
    signupInProgress: false,

    initAuth: () => {
      const prevUnsubscribe = get()._unsubscribe;
      if (typeof prevUnsubscribe === 'function') {
        prevUnsubscribe();
      }

      return new Promise((resolve) => {
        let resolved = false;
        const finishResolve = () => {
          if (!resolved) {
            resolved = true;
            resolve();
          }
        };

        const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
          const isAuthFlowLocked =
            get().googleLoginValidationInProgress || get().signupInProgress;

          if (firebaseUser) {
            // Prevent transient auth-state redirects/races during Login Google validation
            // or multi-step Email signup before saveProfile completes.
            if (isAuthFlowLocked) {
              set({ loading: false });
              finishResolve();
              return;
            }

            const token = await firebaseUser.getIdToken();
            const existingMeta = get().user?.meta;
            const roleFields = await loadUserRole(firebaseUser.uid);
            const intervalId = startSessionMaintenance(firebaseUser);

            set({
              user: {
                ...mapFirebaseUser(firebaseUser),
                meta: existingMeta || null,
                ...roleFields,
              },
              token,
              loading: false,
              _tokenRefreshInterval: intervalId,
            });
          } else {
            startSessionMaintenance(null);
            set({ user: null, token: null, loading: false, _tokenRefreshInterval: null });
          }
          finishResolve();
        });
        set({ _unsubscribe: unsubscribe });
      });
    },

    signup: async (formData) => {
      const email = String(formData.email || '').trim();
      const password = formData.password;
      const fullName = String(formData.fullName || '').trim();

      set({ signupInProgress: true });
      try {
        let activeUser = null;
        // Recover cleanly if a previous signup attempt created the Firebase Auth user
        // in this tab right before a network/validation failure on saveProfile.
        if (
          auth.currentUser
          && String(auth.currentUser.email || '').toLowerCase() === email.toLowerCase()
          && get().user?.onboardingCompleted === false
        ) {
          activeUser = auth.currentUser;
        } else {
          const credential = await createUserWithEmailAndPassword(auth, email, password);
          activeUser = credential.user;
        }

        if (fullName && activeUser.displayName !== fullName) {
          await updateProfile(activeUser, { displayName: fullName });
        }
        const token = await activeUser.getIdToken();

        const saved = await saveProfile(activeUser.uid, {
          fullName,
          name: fullName,
          displayName: fullName,
          email: activeUser.email || email,
          acceptedTermsVersion: formData.tosVersion,
          onboarding: {
            phone: formData.phone || '',
            weeklySpend: formData.weeklySpend || '',
            usedInbound: formData.usedInbound || '',
            verticals: formData.verticals || '',
            hearAbout: formData.hearAbout || '',
            completedAt: new Date().toISOString(),
          },
        });
        const role = saved?.role === 'admin' ? 'admin' : 'agent';

        try {
          await sendEmailVerification(activeUser);
        } catch (err) {
          console.warn('[Auth] Failed to send verification email:', err?.message || err);
        }

        try {
          await sendWelcomeEmail();
        } catch (err) {
          console.warn('[Auth] Failed to trigger welcome email:', err?.message || err);
        }

        const intervalId = startSessionMaintenance(activeUser);
        const roleFields = await loadUserRole(activeUser.uid);

        set({
          user: {
            ...mapFirebaseUser(activeUser),
            ...roleFields,
            name: fullName || roleFields.name || activeUser.displayName,
            role: roleFields.role || role,
            acceptedTermsVersion: formData.tosVersion,
            onboardingCompleted: true,
          },
          token,
          signupInProgress: false,
          _tokenRefreshInterval: intervalId,
        });
      } catch (err) {
        // If Firebase user was created in this attempt, reflect partial session so retry can recover
        if (auth.currentUser && String(auth.currentUser.email || '').toLowerCase() === email.toLowerCase()) {
          try {
            const partialToken = await auth.currentUser.getIdToken();
            set({
              user: {
                ...mapFirebaseUser(auth.currentUser),
                role: 'agent',
                acceptedTermsVersion: null,
                personaStatus: 'unverified',
                onboardingCompleted: false,
              },
              token: partialToken,
            });
          } catch { /* ignore */ }
        }
        set({ signupInProgress: false });
        throw err;
      }
    },

    login: async (email, password) => {
      const trimmedEmail = String(email || '').trim();
      const credential = await signInWithEmailAndPassword(auth, trimmedEmail, password);
      const token = await credential.user.getIdToken();
      const roleFields = await loadUserRole(credential.user.uid);
      const intervalId = startSessionMaintenance(credential.user);
      set({
        user: { ...mapFirebaseUser(credential.user), ...roleFields },
        token,
        _tokenRefreshInterval: intervalId,
      });
    },

    googleLogin: async () => {
      const result = await signInWithPopup(auth, googleProvider);
      const token = await result.user.getIdToken();

      const existing = await getProfile(result.user.uid);
      const roleFields = await loadUserRole(result.user.uid);
      const needsOnboarding = !isProfileOnboarded(existing, roleFields.role);
      const intervalId = startSessionMaintenance(result.user);

      set({
        user: {
          ...mapFirebaseUser(result.user),
          ...roleFields,
          onboardingCompleted: !needsOnboarding,
        },
        token,
        _tokenRefreshInterval: intervalId,
      });
      return { needsOnboarding, user: result.user };
    },

    /** Login page only: reject brand-new Google users; resume onboarding if half-registered. */
    googleSignIn: async () => {
      set({ googleLoginValidationInProgress: true });
      try {
        const result = await signInWithPopup(auth, googleProvider);
        const info = getAdditionalUserInfo(result);
        const rejectGoogleLogin = async () => {
          // Clear local auth state immediately to prevent GuestRoute/redirect race.
          startSessionMaintenance(null);
          set({ user: null, token: null, googleLoginValidationInProgress: false });
          try {
            await signOut(auth);
          } catch {
            // ignore signOut errors here; local auth state is already cleared
          }
          const err = new Error('No account found for this Google account. Please sign up first.');
          err.code = 'auth/no-account-yet';
          throw err;
        };

        if (info?.isNewUser) {
          try {
            await deleteUser(result.user);
          } catch {
            // ignore; we still reject by local clear + signOut below
          }
          await rejectGoogleLogin();
        }

        const token = await result.user.getIdToken();
        const existing = await getProfile(result.user.uid);
        if (!existing) {
          await rejectGoogleLogin();
        }

        const roleFields = await loadUserRole(result.user.uid);
        const needsOnboarding = !isProfileOnboarded(existing, roleFields.role);
        const intervalId = startSessionMaintenance(result.user);

        set({
          user: {
            ...mapFirebaseUser(result.user),
            meta: existing?.meta || null,
            ...roleFields,
            onboardingCompleted: !needsOnboarding,
          },
          token,
          googleLoginValidationInProgress: false,
          _tokenRefreshInterval: intervalId,
        });
        return { needsOnboarding, user: result.user };
      } catch (err) {
        // Clear validation lock for popup errors/cancellations and other failures.
        set({ googleLoginValidationInProgress: false });
        throw err;
      }
    },

    saveGoogleOnboarding: async (formData) => {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error('No authenticated user');
      const displayName = String(formData.fullName || currentUser.displayName || '').trim();
      if (displayName && currentUser.displayName !== displayName) {
        try {
          await updateProfile(currentUser, { displayName });
        } catch {
          // non-fatal
        }
      }
      await saveProfile(currentUser.uid, {
        ...(displayName ? { fullName: displayName, name: displayName, displayName } : {}),
        email: currentUser.email || '',
        acceptedTermsVersion: formData.tosVersion,
        onboarding: {
          phone: formData.phone || '',
          weeklySpend: formData.weeklySpend || '',
          usedInbound: formData.usedInbound || '',
          verticals: formData.verticals || '',
          hearAbout: formData.hearAbout || '',
          completedAt: new Date().toISOString(),
        },
      });

      try {
        await sendWelcomeEmail();
      } catch (err) {
        console.warn('[Auth] Failed to trigger welcome email after Google onboarding:', err?.message || err);
      }

      const roleFields = await loadUserRole(currentUser.uid);
      const intervalId = startSessionMaintenance(currentUser);
      set((state) => ({
        user: {
          ...(state.user || mapFirebaseUser(currentUser)),
          ...roleFields,
          ...(displayName ? { name: displayName } : {}),
          acceptedTermsVersion: formData.tosVersion,
          onboardingCompleted: true,
        },
        _tokenRefreshInterval: intervalId,
      }));
    },

    logout: async () => {
      startSessionMaintenance(null);
      await signOut(auth);
      set({ user: null, token: null, _tokenRefreshInterval: null });
      // Keep brandColor in localStorage so landing / login / signup stay on the
      // accent the user picked in Settings. Next login hydrates from profile.
    },

    resetPassword: async (email) => {
      const trimmed = String(email || '').trim().toLowerCase();
      const res = await fetch(`${getApiBaseUrl()}/api/public/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });

      let payload = null;
      try {
        payload = await res.json();
      } catch {
        payload = null;
      }

      if (!res.ok) {
        const err = new Error(payload?.error || 'Could not send password reset email');
        if (res.status === 429) err.code = 'auth/too-many-requests';
        throw err;
      }

      if (payload?.fallbackClientReset) {
        await initFirebase();
        await sendPasswordResetEmail(auth, trimmed);
      }
    },

    verifyResetCode: async (oobCode) => {
      const trimmed = String(oobCode || '').trim();
      if (!trimmed) {
        const err = new Error('Missing password reset code');
        err.code = 'auth/invalid-action-code';
        throw err;
      }
      await initFirebase();
      return verifyPasswordResetCode(auth, trimmed);
    },

    confirmReset: async (oobCode, newPassword) => {
      const trimmed = String(oobCode || '').trim();
      if (!trimmed) {
        const err = new Error('Missing password reset code');
        err.code = 'auth/invalid-action-code';
        throw err;
      }
      await initFirebase();
      const email = await verifyPasswordResetCode(auth, trimmed);
      await confirmPasswordReset(auth, trimmed, newPassword);

      // Prove the reset succeeded by signing in with the new password, then ask the
      // backend (authenticated) to send the "password changed" security email.
      // Lock initAuth so this short-lived session never redirects the reset page.
      set({ signupInProgress: true });
      try {
        const credential = await signInWithEmailAndPassword(auth, email, newPassword);
        const idToken = await credential.user.getIdToken();
        await fetch(`${getApiBaseUrl()}/api/users/me/password-changed-email`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ method: 'reset' }),
        });
      } catch (err) {
        console.warn('[Auth] Password changed notice failed:', err?.message || err);
      } finally {
        try {
          startSessionMaintenance(null);
          await signOut(auth);
        } catch { /* ignore */ }
        set({ user: null, token: null, signupInProgress: false, _tokenRefreshInterval: null });
      }
      return { email };
    },

    getIdToken: async (forceRefresh = false) => {
      const currentUser = auth.currentUser;
      if (!currentUser) return null;
      return currentUser.getIdToken(forceRefresh);
    },

    /** Re-fetch role from Firestore (e.g. after admin promotion in Console). */
    refreshUserRole: async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      const uid = currentUser.uid;
      const roleFields = await loadUserRole(uid);
      set((state) => (
        state.user?.uid === uid
          ? { user: { ...state.user, ...roleFields } }
          : state
      ));
    },

    /** Update a single field on the user object (used by real-time socket events). */
    setUserField: (field, value) => set((state) => ({
      user: state.user ? { ...state.user, [field]: value } : state.user,
    })),

    updateAvatar: (url) => {
      set((state) => ({
        user: state.user ? { ...state.user, avatar: url } : null,
      }));
    },

    updateName: async (displayName) => {
      const trimmed = String(displayName || '').trim();
      await updateProfile(auth.currentUser, { displayName: trimmed });
      if (trimmed) {
        await saveProfile(auth.currentUser.uid, {
          name: trimmed,
          displayName: trimmed,
          fullName: trimmed,
        });
      }
      set((state) => ({
        user: state.user ? { ...state.user, name: trimmed } : null,
      }));
    },

    updateEmailAddress: async (newEmail, currentPassword) => {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updateEmail(auth.currentUser, newEmail);
      set((state) => ({
        user: state.user ? { ...state.user, email: newEmail } : null,
      }));
    },

    changePassword: async (currentPassword, newPassword) => {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updatePassword(auth.currentUser, newPassword);
      try {
        const freshToken = await auth.currentUser.getIdToken(true);
        set({ token: freshToken });
        await fetch(`${getApiBaseUrl()}/api/users/me/password-changed-email`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${freshToken}` },
        });
      } catch (err) {
        console.warn('[Auth] Password changed notice failed:', err?.message || err);
      }
    },

    deleteAccount: async (currentPassword) => {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
      await reauthenticateWithCredential(auth.currentUser, credential);
      await deleteUser(auth.currentUser);
      startSessionMaintenance(null);
      set({ user: null, token: null, _tokenRefreshInterval: null });
    },
  };
});

export default useAuthStore;
