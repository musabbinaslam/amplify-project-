import { useState } from 'react';
import { Image, Linking, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { FileText, KeyRound, Lock, Mail, MonitorSmartphone } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, Bubble, Button, Card, KV, Label, ListRow, Screen, Segmented, T, TopBar, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { displayName, useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { logOut, signOutEverywhere } from '@/features/profile/account';
import { DeleteAccountSheet, PasswordSheet } from '@/features/profile/SettingsSheets';

type Tab = 'privacy' | 'account';
const TABS: { value: Tab; label: string }[] = [
  { value: 'privacy', label: 'Privacy' },
  { value: 'account', label: 'Account' },
];

async function openWeb(path: string) {
  const url = `${WEB_URL}${path}`;
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    Linking.openURL(url).catch(() => toast.error(`Could not open ${url}`));
  }
}

/** Settings: password and sessions, signing out, deleting the account, and app details. */
export default function SettingsScreen() {
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const sendPasswordReset = useAuth((s) => s.sendPasswordReset);
  const [tab, setTab] = useState<Tab>('privacy');
  const [busy, setBusy] = useState<null | 'reset' | 'logout' | 'everywhere'>(null);
  const [sheet, setSheet] = useState<null | 'password' | 'delete'>(null);

  const name = displayName(user, profile);
  const photo = profile?.avatarUrl || profile?.photoURL || '';
  const hasPassword = Boolean(user?.hasPassword);
  const version = Constants.expoConfig?.version ?? '';

  const emailReset = async () => {
    if (!user?.email) return;
    setBusy('reset');
    try {
      await sendPasswordReset(user.email);
      toast.success(`We sent a link to ${user.email}.`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not send the email. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const leave = async (everywhere: boolean) => {
    const ok = everywhere
      ? await confirm('Sign out everywhere?', 'This ends every session on all your devices, including this phone. If you are live, you will be taken offline first.', 'Sign out everywhere', true)
      : await confirm('Log out?', 'If you are live, you will be taken offline first.', 'Log out');
    if (!ok) return;
    setBusy(everywhere ? 'everywhere' : 'logout');
    try {
      await (everywhere ? signOutEverywhere() : logOut());
    } catch (err) {
      toast.error(errorMessage(err, 'Could not sign out. Try again.'));
      setBusy(null);
    }
  };

  return (
    <Screen gap={14}>
      <TopBar title="Settings" />
      <Segmented options={TABS} value={tab} onChange={setTab} />

      {tab === 'privacy' ? (
        <>
          <Card pad={0} gap={0} style={{ paddingHorizontal: 16 }}>
            {hasPassword ? (
              <ListRow lead={<Bubble icon={Lock} tone="neutral" />} title="Account password" meta="Change your password" onPress={() => setSheet('password')} />
            ) : null}
            <ListRow
              lead={<Bubble icon={hasPassword ? Mail : KeyRound} tone="neutral" />}
              title={hasPassword ? 'Forgot your password?' : 'Set a password'}
              meta={busy === 'reset' ? 'Sending…' : hasPassword ? 'Email me a reset link' : 'You sign in with Google. Email me a link to add a password.'}
              onPress={busy ? undefined : emailReset}
              last
            />
          </Card>

          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Bubble icon={MonitorSmartphone} tone="neutral" />
              <View style={{ flex: 1, gap: 2 }}>
                <T size={16} weight="600">
                  Sessions
                </T>
                <T size={14} color={colors.sub}>
                  Current session · this phone
                </T>
              </View>
            </View>
            <T size={14} color={colors.sub} lh={1.4}>
              Lost a device or shared your login? Sign out everywhere to end every session, including this one.
            </T>
            <Button text="Sign out everywhere" kind="ghost" height={48} loading={busy === 'everywhere'} disabled={busy !== null} onPress={() => leave(true)} />
          </Card>
        </>
      ) : (
        <>
          <Card pad={0} gap={0} style={{ paddingHorizontal: 16 }}>
            <ListRow
              lead={photo ? <Image source={{ uri: photo }} accessibilityIgnoresInvertColors style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.avatar }} /> : <Avatar name={name} bg={colors.green} fg={colors.onGreen} />}
              title={name}
              meta={user?.email || profile?.email || ''}
              accessibilityLabel={`${name}. Opens your profile.`}
              onPress={() => router.push('/profile')}
              last
            />
          </Card>

          <Button text="Log out" kind="ghost" loading={busy === 'logout'} disabled={busy !== null} onPress={() => leave(false)} />

          <Label>About</Label>
          <Card pad={0} gap={0} style={{ paddingHorizontal: 16 }}>
            <KV k="App version" v={version || 'Unknown'} />
            <ListRow lead={<Bubble icon={FileText} tone="neutral" />} title="Terms of Service" meta="Opens callsflow.io" onPress={() => openWeb('/terms')} />
            <ListRow lead={<Bubble icon={FileText} tone="neutral" />} title="Privacy Policy" meta="Opens callsflow.io" onPress={() => openWeb('/privacy')} last />
          </Card>

          {hasPassword ? (
            <View style={{ backgroundColor: '#1f1310', borderRadius: 20, padding: 16, gap: 10 }}>
              <T size={17} weight="600">
                Delete account
              </T>
              <T size={14} color={colors.textDim} lh={1.4}>
                This action cannot be undone. You&apos;ll confirm with your password.
              </T>
              <Button text="Delete account" kind="danger" height={48} disabled={busy !== null} onPress={() => setSheet('delete')} />
            </View>
          ) : null}
        </>
      )}

      {sheet === 'password' ? <PasswordSheet onClose={() => setSheet(null)} /> : null}
      {sheet === 'delete' ? <DeleteAccountSheet onClose={() => setSheet(null)} /> : null}
    </Screen>
  );
}
