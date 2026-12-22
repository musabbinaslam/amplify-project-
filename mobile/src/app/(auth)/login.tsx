import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors } from '@/theme';
import { Banner, Button, Field } from '@/components/ui';
import { authErrorMessage } from '@/lib/firebase';
import { onboardingCompleted, useAuth } from '@/store/auth';
import { toast } from '@/store/toast';
import { PasswordField } from '@/features/auth/fields';
import { GoogleSection } from '@/features/auth/google';
import { AuthHeader, AuthScreen, Brand, FooterPrompt, Spacer, TextLink } from '@/features/auth/parts';
import { dropGhostSession, settleSession } from '@/features/auth/session';
import { EMAIL_RE } from '@/features/auth/signupConfig';
import { useSignup } from '@/features/auth/signupStore';

type Problem = { text: string; field?: 'email' | 'password' | 'both'; signUp?: boolean };

export default function Login() {
  const params = useLocalSearchParams<{ email?: string }>();
  const fatal = useAuth((s) => s.fatal);
  const [email, setEmail] = useState(() => String(params.email ?? '').trim());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  /** A finished account is sent into the app by the (auth) layout; an unfinished one resumes sign-up. */
  const enter = async () => {
    const profile = await settleSession();
    if (!onboardingCompleted(profile)) {
      useSignup.getState().reset();
      toast.info('Finish setting up your profile to continue.');
      router.replace('/signup/profile');
      return;
    }
    toast.success('Welcome back!');
  };

  const submit = async () => {
    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) return setProblem({ text: 'Enter a valid email address.', field: 'email' });
    if (!password) return setProblem({ text: 'Enter your password.', field: 'password' });
    setProblem(null);
    setBusy(true);
    try {
      await useAuth.getState().signIn(trimmed, password);
      await enter();
    } catch (err) {
      setProblem({ text: authErrorMessage(err), field: 'both' });
    } finally {
      setBusy(false);
    }
  };

  const emailBad = problem?.field === 'email' || problem?.field === 'both';
  const passwordBad = problem?.field === 'password' || problem?.field === 'both';
  const trimmedEmail = email.trim();

  return (
    <AuthScreen hero>
      <Brand />
      <AuthHeader eyebrow="Agent portal" title="Welcome back" sub="Sign in to access your dashboard and go live." />

      {fatal ? <Banner tone="red" text={fatal} /> : null}
      {problem ? (
        <Banner
          tone="red"
          text={problem.text}
          action={problem.signUp ? <Button text="Sign up" kind="soft" height={44} onPress={() => router.push('/signup')} /> : undefined}
        />
      ) : null}

      <GoogleSection
        mode="login"
        disabled={busy}
        onBusyChange={setGoogleBusy}
        onSignedIn={enter}
        onError={(text, code) => {
          const noAccount = code === 'auth/no-account-yet';
          if (noAccount) dropGhostSession();
          setProblem({ text, signUp: noAccount });
        }}
      />

      <Field
        label="Email"
        placeholder="you@agency.com"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          if (emailBad) setProblem(null);
        }}
        // Red outline only: the banner above already carries the message.
        style={emailBad ? { borderColor: colors.red } : undefined}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        editable={!busy}
      />
      <PasswordField
        label="Password"
        placeholder="Your password"
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          if (passwordBad) setProblem(null);
        }}
        invalid={passwordBad}
        visible={showPassword}
        onToggleVisible={() => setShowPassword((v) => !v)}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        editable={!busy}
      />
      <View style={{ marginVertical: -8 }}>
        <TextLink
          text="Forgot password?"
          align="flex-end"
          onPress={() => router.push(trimmedEmail ? { pathname: '/forgot', params: { email: trimmedEmail } } : '/forgot')}
        />
      </View>

      <Button text="Sign in" loading={busy} disabled={googleBusy} onPress={submit} />

      <Spacer />
      <FooterPrompt prompt="New to CallsFlow?" link="Sign up" onPress={() => router.push('/signup')} />
    </AuthScreen>
  );
}
