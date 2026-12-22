import { EmailAuthProvider, deleteUser, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { api } from '@/lib/api';
import { DEMO } from '@/lib/config';
import { authErrorMessage, getFirebaseAuth } from '@/lib/firebase';
import { endVoiceSessionForSignOut } from '@/services/voice/session';
import { useAuth } from '@/store/auth';

/** Firebase needs the current password again before a password change or account deletion. */
async function reauthenticate(currentPassword: string) {
  const auth = await getFirebaseAuth();
  const user = auth.currentUser;
  if (!user?.email) throw new Error('Log in again and retry.');
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  return user;
}

/** Sentence for a failed password check; other Firebase errors use the shared wording. */
export function passwordErrorMessage(err: unknown) {
  const code = (err as { code?: string })?.code ?? '';
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') return 'Current password is incorrect.';
  return authErrorMessage(err);
}

/** Same steps as the website: re-authenticate, change it, then send the "password changed" notice. */
export async function changePassword(currentPassword: string, newPassword: string) {
  if (!DEMO) {
    const user = await reauthenticate(currentPassword);
    await updatePassword(user, newPassword);
    await user.getIdToken(true);
  }
  // The password is already changed; the notice email is best effort.
  await api('/api/users/me/password-changed-email', { method: 'POST', body: {} }).catch(() => {});
}

/** Takes the agent offline, then signs out on this device. */
export async function logOut() {
  await endVoiceSessionForSignOut();
  await useAuth.getState().signOut();
}

/** Ends every session on every device (the server revokes the refresh tokens), then signs out here. */
export async function signOutEverywhere() {
  await endVoiceSessionForSignOut();
  await api('/api/auth/revoke', { method: 'POST', body: {} });
  await useAuth.getState().signOut();
}

/** Permanently deletes the sign-in account. Password accounts only, like the website. */
export async function deleteAccount(currentPassword: string) {
  if (DEMO) return logOut();
  const user = await reauthenticate(currentPassword);
  await endVoiceSessionForSignOut();
  await deleteUser(user);
}
