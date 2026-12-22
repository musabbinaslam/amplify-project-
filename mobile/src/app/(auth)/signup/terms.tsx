import { useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { TriangleAlert } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Button, Card, KV, Sheet, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { DEMO } from '@/lib/config';
import { phone as formatPhone } from '@/lib/format';
import { displayName, useAuth } from '@/store/auth';
import { buildInternationalPhone } from '@/features/auth/countries';
import { CheckRow } from '@/features/auth/fields';
import { completeSignup } from '@/features/auth/finishSignup';
import { TOS_HEADER, TOS_TEXT } from '@/features/auth/legal';
import { AuthScreen, SignupSteps, Spacer, TextLink } from '@/features/auth/parts';
import { accountLabel } from '@/features/auth/signupConfig';
import { useSignup } from '@/features/auth/signupStore';

const listOf = (value: string | string[] | undefined) => (Array.isArray(value) ? value.join(', ') : (value ?? ''));

/** Sign-up step 3: review the details, accept the terms, finish. */
export default function SignupTerms() {
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const form = useSignup();
  const [agreed, setAgreed] = useState(false);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Opened out of order (deep link, reload): the earlier steps come first.
  if (status === 'signedOut') return <Redirect href="/signup" />;
  if (!DEMO && !done && !busy && profile && !profile.onboarding?.completedAt) return <Redirect href="/signup/profile" />;

  const finish = async () => {
    setError(null);
    setBusy(true);
    try {
      await completeSignup(useSignup.getState());
      setDone(true);
      // Identity check comes next, as on the website; it can be skipped until the first call.
      router.replace({ pathname: '/verify', params: { from: 'signup' } });
      useSignup.getState().reset();
    } catch (err) {
      setError(errorMessage(err, 'Couldn’t finish sign-up. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  // The form is empty after a reload, so fall back to what the profile step saved.
  const saved = profile?.onboarding;
  const phoneText = form.phone ? buildInternationalPhone(form.phoneCountry, form.phone) : (saved?.phone ?? '');
  const rows = (
    [
      ['Account', accountLabel(form.track, form.inviteName)],
      ['Name', form.fullName || displayName(user, profile)],
      ['Email', user?.email || form.email],
      ['Agency', form.track === 'agency' ? form.agencyName.trim() : ''],
      ['Phone', phoneText ? formatPhone(phoneText) : ''],
      ['Verticals', form.verticals.length ? form.verticals.join(', ') : listOf(saved?.verticals)],
    ] as const
  ).filter(([, value]) => value);

  const total = form.sawAccountStep ? 3 : 2;

  return (
    <AuthScreen gap={16}>
      <SignupSteps step={total} total={total} label="Review & terms" onBack={() => (router.canGoBack() ? router.back() : router.replace('/signup/profile'))} />
      <T size={28} weight="600" lh={1.15} accessibilityRole="header">
        Review and agree
      </T>

      <Card pad={0} gap={0} style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
        {rows.map(([k, v], i) => (
          <KV key={k} k={k} v={v} last={i === rows.length - 1} />
        ))}
      </Card>

      <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 16, backgroundColor: '#1c1808', borderWidth: 1, borderColor: 'rgba(255,207,51,0.4)' }}>
        <TriangleAlert size={20} color={colors.yellow} style={{ marginTop: 1 }} />
        <View style={{ flex: 1, gap: 2 }}>
          <T size={15} lh={1.4} color="#e4e2e2">
            <T size={15} weight="700" color={colors.yellow}>
              Credits are non-refundable.
            </T>{' '}
            Review the full terms before you create your account.
          </T>
          <TextLink text="Read the Terms of Service and Privacy Policy" align="flex-start" onPress={() => setReading(true)} />
        </View>
      </View>

      <CheckRow checked={agreed} onToggle={() => setAgreed((v) => !v)} label="I agree to the Terms of Service and Privacy Policy" disabled={busy} />

      {error ? <Banner tone="red" text={error} /> : null}

      <Spacer />
      {agreed ? (
        <Button text={form.viaGoogle || !form.sawAccountStep ? 'Complete setup' : 'Create account'} loading={busy} onPress={finish} />
      ) : (
        <Button text="Agree to the terms to continue" kind="soft" disabled />
      )}

      <Sheet
        visible={reading}
        onClose={() => setReading(false)}
        title="Terms of Service"
        footer={
          <Button
            text="I agree"
            onPress={() => {
              setAgreed(true);
              setReading(false);
            }}
          />
        }
      >
        <T size={15} weight="600" lh={1.5}>
          {TOS_HEADER}
        </T>
        <T size={14} lh={1.55} color={colors.textDim} selectable>
          {TOS_TEXT}
        </T>
      </Sheet>
    </AuthScreen>
  );
}
