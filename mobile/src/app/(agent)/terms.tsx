import { useState } from 'react';
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { colors, radius } from '@/theme';
import { Banner, Button, confirm, Screen, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { TOS_VERSION } from '@/lib/config';
import { needsTerms, useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { CheckRow } from '@/features/auth/fields';
import { acceptTerms } from '@/features/auth/finishSignup';
import { TOS_HEADER, TOS_TEXT } from '@/features/auth/legal';
import { TextLink } from '@/features/auth/parts';
import { logOut } from '@/features/profile/account';

/**
 * Terms gate for an account whose accepted version is out of date (the (agent)
 * layout sends it here). Opened by an account that is up to date, it just shows the terms.
 */
export default function Terms() {
  const profile = useAuth((s) => s.profile);
  const refreshProfile = useAuth((s) => s.refreshProfile);
  // Decided once: accepting updates the profile, and the page must not switch layout while it leaves.
  const [mustAccept] = useState(() => needsTerms(profile));
  const [accepted, setAccepted] = useState(false);
  const [reachedEnd, setReachedEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frame, setFrame] = useState(0);
  const [content, setContent] = useState(0);

  // Like the website, the box unlocks once the terms were scrolled to the end (or fit without scrolling).
  const fits = frame > 0 && content > 0 && content <= frame + 10;
  const canTick = reachedEnd || fits;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    if (contentSize.height - contentOffset.y <= layoutMeasurement.height + 10) setReachedEnd(true);
  };

  const accept = async () => {
    setError(null);
    setBusy(true);
    try {
      await acceptTerms();
      await refreshProfile();
      toast.success('Terms accepted.');
      router.replace('/');
    } catch (err) {
      setError(errorMessage(err, 'Couldn’t save your acceptance. Try again.'));
      setBusy(false);
    }
  };

  const signOut = async () => {
    if (!(await confirm('Sign out?', 'You need to accept the terms to keep using CallsFlow.', 'Sign out'))) return;
    await logOut();
  };

  const text = (
    <ScrollView
      style={{ flex: 1, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      onScroll={onScroll}
      scrollEventThrottle={64}
      onLayout={(e) => setFrame(e.nativeEvent.layout.height)}
      onContentSizeChange={(_w, h) => setContent(h)}
      accessibilityLabel="Terms of Service and Privacy Policy"
    >
      <T size={16} weight="600" lh={1.4}>
        {TOS_HEADER}
      </T>
      <T size={14} lh={1.55} color={colors.textDim} selectable>
        {TOS_TEXT}
      </T>
    </ScrollView>
  );

  if (!mustAccept) {
    return (
      <Screen scroll={false}>
        <TopBar title="Terms of Service" />
        {text}
        <T size={14} color={colors.sub} center>
          You accepted this version ({TOS_VERSION}).
        </T>
      </Screen>
    );
  }

  return (
    <Screen
      scroll={false}
      gap={14}
      footer={
        <>
          <CheckRow
            checked={accepted}
            disabled={!canTick || busy}
            onToggle={() => setAccepted((v) => !v)}
            label={canTick ? 'I have read and agree to the Terms of Service & Privacy Policy' : 'Scroll to the end of the terms to agree'}
          />
          {error ? <Banner tone="red" text={error} /> : null}
          <Button text="Accept and continue" disabled={!accepted} loading={busy} onPress={accept} />
          <TextLink text="Sign out" color={colors.sub} disabled={busy} onPress={signOut} />
        </>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
        <ShieldCheck size={24} color={colors.green} />
        <T size={22} weight="600" accessibilityRole="header">
          Important update
        </T>
      </View>
      <T size={15} lh={1.4} color={colors.sub}>
        We’ve updated our Terms of Service and Privacy Policy. To continue using CallsFlow, review and accept the latest terms.
      </T>
      {text}
    </Screen>
  );
}
