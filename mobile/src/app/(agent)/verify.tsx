import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ShieldAlert, ShieldCheck } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Button, Card } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { WEB_URL } from '@/lib/config';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { AuthHeader, AuthScreen, Brand, HeroIcon, NumberedRow, Spacer, TextLink } from '@/features/auth/parts';
import { confirmInquiry, personaAvailable, runIdentityCheck, type PersonaOutcome } from '@/features/auth/persona';

const STEPS = [
  ['Photo of your ID', 'Driver’s license or passport'],
  ['A quick selfie', 'Matched against your ID'],
  ['Review', 'Usually done in a few minutes'],
] as const;

/** Identity check (Persona). Required before the first call; reached after sign-up and from the Calls tab. */
export default function Verify() {
  const { from, inquiryId } = useLocalSearchParams<{ from?: string; inquiryId?: string }>();
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const refreshProfile = useAuth((s) => s.refreshProfile);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState<Exclude<PersonaOutcome, { status: 'verified' | 'cancelled' }> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const status = profile?.personaStatus ?? 'unverified';
  const verified = status === 'verified';
  const failed = !verified && (status === 'failed' || note?.status === 'failed');
  const fromSignup = from === 'signup';

  /** New accounts continue to the welcome page; everyone else returns to where they came from. */
  const leave = () => {
    if (fromSignup) router.replace('/welcome');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const start = async () => {
    if (!user) return;
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const outcome = await runIdentityCheck(user.uid);
      // The server may also have been told by Persona directly, so always reload the status.
      const fresh = await refreshProfile();
      if (outcome.status === 'verified' || fresh?.personaStatus === 'verified') {
        toast.success('Identity verified.');
      } else if (outcome.status === 'cancelled') {
        toast.info('Verification cancelled.');
      } else {
        setNote(outcome);
      }
    } catch (err) {
      setError(`We couldn’t confirm your check: ${errorMessage(err)}`);
    } finally {
      setBusy(false);
    }
  };

  // Opened by the return link itself (the browser sheet was gone by the time the check finished).
  useEffect(() => {
    if (!inquiryId || !/^inq_[A-Za-z0-9]{8,64}$/.test(inquiryId)) return;
    let active = true;
    confirmInquiry(inquiryId)
      .then(async (outcome) => {
        const fresh = await refreshProfile();
        if (!active) return;
        if (outcome.status === 'verified' || fresh?.personaStatus === 'verified') toast.success('Identity verified.');
        else if (outcome.status !== 'cancelled') setNote(outcome);
      })
      .catch((err) => active && setError(`We couldn’t confirm your check: ${errorMessage(err)}`));
    return () => {
      active = false;
    };
  }, [inquiryId, refreshProfile]);

  const refresh = async () => {
    setRefreshing(true);
    await refreshProfile();
    setRefreshing(false);
  };

  const openWebsite = () =>
    Linking.openURL(`${WEB_URL}/app/take-calls`).catch(() => toast.error(`Couldn’t open the browser. Go to ${WEB_URL.replace(/^https?:\/\//, '')} to finish.`));

  return (
    <AuthScreen hero gap={20} onRefresh={refresh} refreshing={refreshing}>
      <Brand />
      <HeroIcon icon={failed ? ShieldAlert : ShieldCheck} tone={failed ? 'red' : 'green'} />

      {verified ? (
        <AuthHeader eyebrow="Identity check" title="You’re verified" sub="Your identity is confirmed. You can take inbound calls." />
      ) : failed ? (
        <AuthHeader eyebrow="Identity check" title="Verification didn’t pass" sub="Your last identity check wasn’t approved. You can try again with a valid ID and clear photos." />
      ) : (
        <AuthHeader eyebrow={fromSignup ? 'One last step' : 'Identity check'} title="Verify your identity" sub="Please complete a quick identity check before taking inbound calls." />
      )}

      <Card pad={0} gap={0} style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        {STEPS.map(([title, meta], i) => (
          <NumberedRow key={title} n={i + 1} title={title} meta={meta} done={verified} last={i === STEPS.length - 1} />
        ))}
      </Card>

      {!verified && note?.status === 'pending' ? <Banner tone="yellow" text={note.message} /> : null}
      {!verified && note?.status === 'failed' ? <Banner tone="red" text={note.message} /> : null}
      {error ? <Banner tone="red" text={error} /> : null}
      {!verified && !personaAvailable ? (
        <Banner
          tone="yellow"
          text="The identity check isn’t configured in this build of the app. Finish it on the CallsFlow website, then pull down here to refresh."
          action={<Button text="Finish on the website" kind="soft" height={44} onPress={openWebsite} />}
        />
      ) : null}

      <Spacer />
      <View style={{ gap: 6 }}>
        {verified ? (
          <Button text="Continue" onPress={leave} />
        ) : (
          <>
            {personaAvailable ? <Button text={failed || note ? 'Try again' : 'Start verification'} loading={busy} onPress={start} /> : null}
            <TextLink text="I’ll do this later" color={colors.text} disabled={busy} onPress={leave} />
          </>
        )}
      </View>
    </AuthScreen>
  );
}
