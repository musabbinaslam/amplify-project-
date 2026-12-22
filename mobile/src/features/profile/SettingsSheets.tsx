import { useState } from 'react';
import { colors } from '@/theme';
import { Button, Field, Sheet, T } from '@/components/ui';
import { toast } from '@/store/toast';
import { changePassword, deleteAccount, passwordErrorMessage } from './account';

/** Change password: current, new, confirm. Mount with a fresh `key` each time it opens. */
export function PasswordSheet({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: 'current' | 'next' | 'again'; text: string } | null>(null);

  const save = async () => {
    // Same checks, in the same order, as the website.
    if (!current) return setError({ field: 'current', text: 'Enter your current password.' });
    if (next.length < 6) return setError({ field: 'next', text: 'Use at least 6 characters.' });
    if (next !== again) return setError({ field: 'again', text: 'The new passwords do not match.' });
    if (next === current) return setError({ field: 'next', text: 'Choose a password different from your current one.' });
    setError(null);
    setBusy(true);
    try {
      await changePassword(current, next);
      toast.success('Password updated');
      onClose();
    } catch (err) {
      setError({ field: 'current', text: passwordErrorMessage(err) });
      setBusy(false);
    }
  };

  const errorFor = (field: 'current' | 'next' | 'again') => (error?.field === field ? error.text : undefined);
  return (
    <Sheet visible onClose={onClose} title="Change password" footer={<Button text="Update password" loading={busy} disabled={busy} onPress={save} />}>
      <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" error={errorFor('current')} />
      <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" hint="At least 6 characters." error={errorFor('next')} />
      <Field label="Confirm new password" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" error={errorFor('again')} />
    </Sheet>
  );
}

/** Delete account: type DELETE and the password, as on the website. */
export function DeleteAccountSheet({ onClose }: { onClose: () => void }) {
  const [phrase, setPhrase] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = phrase.trim().toUpperCase() === 'DELETE' && password.length > 0;

  const remove = async () => {
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      await deleteAccount(password);
      toast.success('Account deleted');
      // Signing out unmounts this screen; nothing more to do here.
    } catch (err) {
      setError(passwordErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Sheet visible onClose={onClose} title="Delete account" footer={<Button text="Delete my account" kind="danger" loading={busy} disabled={busy || !ready} onPress={remove} />}>
      <T size={15} lh={1.45} color={colors.textDim}>
        This cannot be undone. Your profile, scripts and settings are permanently deleted, usually within a few minutes.
      </T>
      <Field label='Type "DELETE" to continue' value={phrase} onChangeText={setPhrase} autoCapitalize="characters" autoCorrect={false} placeholder="DELETE" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="current-password" textContentType="password" error={error || undefined} />
    </Sheet>
  );
}
