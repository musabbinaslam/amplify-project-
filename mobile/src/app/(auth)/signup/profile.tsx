import { useEffect, useState } from 'react';
import { Redirect, router } from 'expo-router';
import { Banner, Button, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { DEMO } from '@/lib/config';
import { useAuth } from '@/store/auth';
import { ChoiceGroup, ChoicePill, PhoneField, SelectField } from '@/features/auth/fields';
import { saveOnboarding } from '@/features/auth/finishSignup';
import { AuthScreen, FooterPrompt, SignupSteps, Spacer } from '@/features/auth/parts';
import { HEAR_ABOUT_OPTIONS, SPENDING_OPTIONS, USED_INBOUND_OPTIONS, VERTICALS, validateProfile, type Errors } from '@/features/auth/signupConfig';
import { useSignup } from '@/features/auth/signupStore';

type FieldName = 'phone' | 'weeklySpend' | 'hearAbout' | 'usedInbound' | 'verticals';

/**
 * Sign-up step 2: the onboarding questions. Also where a signed-in account
 * that never finished sign-up lands (see the (agent) layout).
 */
export default function SignupProfile() {
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const form = useSignup();
  const { update } = form;
  const [errors, setErrors] = useState<Errors<FieldName>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // A resumed sign-up starts with an empty form: take the name and email from the account.
  const knownName = profile?.fullName || user?.name || '';
  const knownEmail = user?.email || '';
  useEffect(() => {
    const current = useSignup.getState();
    if (!current.fullName && knownName) update({ fullName: knownName });
    if (!current.email && knownEmail) update({ email: knownEmail });
  }, [knownName, knownEmail, update]);

  if (status === 'signedOut' && !signingOut) return <Redirect href="/signup" />;

  const clear = (field: FieldName) => {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const submit = async () => {
    const found = validateProfile(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setFormError(null);
    setBusy(true);
    try {
      await saveOnboarding(useSignup.getState());
      router.push('/signup/terms');
    } catch (err) {
      setFormError(errorMessage(err, 'Couldn’t save your profile. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    setSigningOut(true);
    await useAuth.getState().signOut();
    useSignup.getState().reset();
    router.dismissTo('/login');
  };

  const total = form.sawAccountStep ? 3 : 2;
  const joining = form.track === 'join' && form.inviteName ? `Joining ${form.inviteName}.` : form.track === 'agency' && form.agencyName.trim() ? `Applying as ${form.agencyName.trim()}.` : '';

  return (
    <AuthScreen gap={14}>
      {/* Back goes to the account type, never to the account step: the login already exists. */}
      <SignupSteps step={total - 1} total={total} label="Profile" onBack={() => (router.canGoBack() ? router.back() : router.replace('/signup'))} />
      <T size={28} weight="600" lh={1.15} accessibilityRole="header">
        Tell us about your book
      </T>

      {joining ? <Banner tone="green" text={joining} /> : null}
      {formError ? <Banner tone="red" text={formError} /> : null}

      <PhoneField
        label="Phone"
        country={form.phoneCountry}
        onCountry={(code) => update({ phoneCountry: code })}
        value={form.phone}
        onChangeText={(v) => {
          update({ phone: v });
          clear('phone');
        }}
        error={errors.phone}
      />
      <SelectField
        label="Weekly lead spend"
        value={form.weeklySpend}
        options={SPENDING_OPTIONS}
        onChange={(v) => {
          update({ weeklySpend: v });
          clear('weeklySpend');
        }}
        error={errors.weeklySpend}
      />
      <SelectField
        label="How did you hear about us?"
        value={form.hearAbout}
        options={HEAR_ABOUT_OPTIONS}
        onChange={(v) => {
          update({ hearAbout: v });
          clear('hearAbout');
        }}
        error={errors.hearAbout}
      />
      <ChoiceGroup label="Used inbound calls before?" error={errors.usedInbound} grid>
        {USED_INBOUND_OPTIONS.map((opt) => (
          <ChoicePill
            key={opt}
            text={opt}
            selected={form.usedInbound === opt}
            error={Boolean(errors.usedInbound)}
            onPress={() => {
              update({ usedInbound: opt });
              clear('usedInbound');
            }}
          />
        ))}
      </ChoiceGroup>
      <ChoiceGroup label="Vertical interest" error={errors.verticals}>
        {VERTICALS.map((opt) => (
          <ChoicePill
            key={opt}
            text={opt}
            round
            selected={form.verticals.includes(opt)}
            error={Boolean(errors.verticals)}
            onPress={() => {
              form.toggleVertical(opt);
              clear('verticals');
            }}
          />
        ))}
      </ChoiceGroup>

      <Spacer />
      <Button text="Continue" loading={busy} onPress={submit} />
      {user && !DEMO ? <FooterPrompt prompt={`Signed in as ${user.email || 'your account'}.`} link="Sign out" onPress={signOut} /> : null}
    </AuthScreen>
  );
}
