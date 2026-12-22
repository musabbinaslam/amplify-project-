import { useEffect, useState } from 'react';
import { Redirect, router } from 'expo-router';
import { Banner, Button, Field, T } from '@/components/ui';
import { DEMO } from '@/lib/config';
import { authErrorMessage } from '@/lib/firebase';
import { onboardingCompleted, useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { PasswordField } from '@/features/auth/fields';
import { GoogleSection } from '@/features/auth/google';
import { AuthScreen, FooterPrompt, SignupSteps, Spacer } from '@/features/auth/parts';
import { settleSession } from '@/features/auth/session';
import { ACCOUNT_FIELD_ERRORS, validateAccount, type Errors } from '@/features/auth/signupConfig';
import { useSignup } from '@/features/auth/signupStore';

type FieldName = 'fullName' | 'email' | 'password' | 'confirmPassword';

/** Sign-up step 1: create the login with Google or with an email and password. */
export default function SignupAccount() {
  const status = useAuth((s) => s.status);
  const fatal = useAuth((s) => s.fatal);
  const update = useSignup((s) => s.update);
  const [fullName, setFullName] = useState(() => useSignup.getState().fullName);
  const [email, setEmail] = useState(() => useSignup.getState().email);
  // The password stays in this screen; it is never put in the shared sign-up store.
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Errors<FieldName>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  // Set once this screen starts moving on, so the redirect below cannot fire a second navigation.
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    update({ sawAccountStep: true });
  }, [update]);

  // Already has an account (came back with the system back button): continue with the profile.
  if (status === 'signedIn' && !DEMO && !busy && !googleBusy && !leaving) return <Redirect href="/signup/profile" />;

  const clear = (field: FieldName) => {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const submit = async () => {
    const found = validateAccount({ fullName, email, password, confirmPassword });
    setErrors(found);
    if (Object.keys(found).length) return;
    setFormError(null);
    setBusy(true);
    try {
      if (!DEMO) {
        await useAuth.getState().signUp(email, password, fullName);
        await settleSession();
      }
      update({ fullName: fullName.trim(), email: email.trim(), viaGoogle: false });
      setLeaving(true);
      router.replace('/signup/profile');
    } catch (err) {
      const fieldError = ACCOUNT_FIELD_ERRORS[(err as { code?: string })?.code ?? ''];
      if (fieldError) setErrors({ [fieldError[0]]: fieldError[1] });
      else setFormError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  /** Google accounts that already finished sign-up go straight into the app. */
  const afterGoogle = async () => {
    setLeaving(true);
    const profile = await settleSession();
    const user = useAuth.getState().user;
    if (onboardingCompleted(profile)) {
      useSignup.getState().reset();
      toast.success('Welcome back!');
      router.replace('/');
      return;
    }
    update({ viaGoogle: true, fullName: user?.name || fullName.trim(), email: user?.email || '' });
    router.replace('/signup/profile');
  };

  const locked = busy || googleBusy;

  return (
    <AuthScreen gap={14}>
      <SignupSteps step={1} total={3} label="Account" onBack={() => (router.canGoBack() ? router.back() : router.replace('/signup'))} />
      <T size={28} weight="600" lh={1.15} accessibilityRole="header">
        Create your account
      </T>

      {fatal ? <Banner tone="red" text={fatal} /> : null}
      {formError ? <Banner tone="red" text={formError} /> : null}

      <GoogleSection mode="signup" disabled={busy} onBusyChange={setGoogleBusy} onSignedIn={afterGoogle} onError={(text) => setFormError(text)} />

      <Field
        label="Full name"
        placeholder="First and last name"
        value={fullName}
        onChangeText={(v) => {
          setFullName(v);
          clear('fullName');
        }}
        error={errors.fullName}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        editable={!locked}
      />
      <Field
        label="Email"
        placeholder="you@agency.com"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          clear('email');
        }}
        error={errors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        editable={!locked}
      />
      <PasswordField
        label="Password"
        placeholder="6+ characters"
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          clear('password');
        }}
        error={errors.password}
        visible={showPassword}
        onToggleVisible={() => setShowPassword((v) => !v)}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        editable={!locked}
      />
      <PasswordField
        label="Confirm password"
        placeholder="Repeat your password"
        value={confirmPassword}
        onChangeText={(v) => {
          setConfirmPassword(v);
          clear('confirmPassword');
        }}
        error={errors.confirmPassword}
        visible={showPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
        editable={!locked}
      />

      <Spacer />
      <Button text="Continue" loading={busy} disabled={googleBusy} onPress={submit} />
      <FooterPrompt prompt="Already have an account?" link="Sign in" onPress={() => router.dismissTo('/login')} />
    </AuthScreen>
  );
}
