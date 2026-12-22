import { DEMO } from '@/lib/config';
import { currentAuth } from '@/lib/firebase';
import type { Profile } from '@/lib/types';
import { useAuth } from '@/store/auth';

/**
 * Waits until the auth listener has finished loading a fresh sign-in, then
 * returns the profile. Screens use it to decide where a just-signed-in user goes
 * (into the app, or back to finish sign-up).
 */
export async function settleSession(): Promise<Profile | null> {
  if (useAuth.getState().status === 'signedIn') {
    // Already signed in (for example switching accounts): the stored profile may be the old one.
    return useAuth.getState().refreshProfile();
  }
  await new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(finish, 8000);
    const unsubscribe = useAuth.subscribe((s) => {
      if (s.status === 'signedIn') finish();
    });
  });
  return useAuth.getState().profile;
}

/**
 * Call after a Google sign-in was refused ("no account yet"). The store removes
 * that new Google user and signs out, but its auth listener can still be loading
 * the removed user's profile and then marks the app signed in with nobody behind
 * it. This watches for that for a few seconds and puts the store back to signed out.
 */
export function dropGhostSession() {
  if (DEMO) return;
  const fix = () => {
    if (useAuth.getState().status === 'signedIn' && !currentAuth()?.currentUser) {
      useAuth.setState({ status: 'signedOut', user: null, profile: null, profileError: null });
    }
  };
  fix();
  const unsubscribe = useAuth.subscribe(fix);
  setTimeout(unsubscribe, 15_000);
}
