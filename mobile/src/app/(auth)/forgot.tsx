import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { MailCheck } from 'lucide-react-native';
import { Banner, Button, Field } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { SUPPORT_EMAIL } from '@/lib/config';
import { useAuth } from '@/store/auth';
import { AuthHeader, AuthScreen, Brand, FooterPrompt, HeroIcon, Spacer, TextLink } from '@/features/auth/parts';
import { EMAIL_RE } from '@/features/auth/signupConfig';

/** Same wait as the website before the link can be sent again. */
const RESEND_COOLDOWN_SECONDS = 60;

const countdown = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

export default function Forgot() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(() => String(params.email ?? '').trim());
  const [sentTo, setSentTo] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const waiting = cooldown > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [waiting]);

  const send = async (target: string) => {
    const address = target.trim().toLowerCase();
    if (!EMAIL_RE.test(address)) return setFieldError('Enter a valid email address.');
    setError(null);
    setBusy(true);
    try {
      await useAuth.getState().sendPasswordReset(address);
      // The same confirmation whether or not the address has an account.
      setSentTo(address);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(errorMessage(err, 'Couldn’t send the reset email. Try again in a moment.'));
    } finally {
      setBusy(false);
    }
  };

  const backToLogin = () => {
    const address = (sentTo || email).trim();
    router.dismissTo(address ? { pathname: '/login', params: { email: address } } : '/login');
  };

  return (
    <AuthScreen hero gap={28}>
      <Brand />

      {sentTo ? (
        <View style={{ gap: 18 }}>
          <HeroIcon icon={MailCheck} />
          <AuthHeader
            eyebrow="Account recovery"
            title="Check your inbox"
            sub={`If an account exists for ${sentTo}, we sent a password reset link from ${SUPPORT_EMAIL}. Check your spam or promotions folder if it doesn’t arrive within a minute.`}
          />
          {error ? <Banner tone="red" text={error} /> : null}
          <Button
            kind="ghost"
            text={waiting ? `Resend in ${countdown(cooldown)}` : 'Resend reset link'}
            loading={busy}
            disabled={waiting}
            onPress={() => send(sentTo)}
          />
          <TextLink
            text="Use a different email address"
            onPress={() => {
              setSentTo('');
              setCooldown(0);
              setError(null);
            }}
          />
        </View>
      ) : (
        <View style={{ gap: 18 }}>
          <AuthHeader eyebrow="Account recovery" title="Forgot password?" sub="Enter the email on your account and we’ll send a reset link." />
          {error ? <Banner tone="red" text={error} /> : null}
          <Field
            label="Email address"
            placeholder="you@agency.com"
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              setFieldError(null);
            }}
            error={fieldError}
            hint="Works for email and password accounts, and for Google accounts if you’d like to add a password."
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="send"
            onSubmitEditing={() => send(email)}
            editable={!busy}
          />
          <Button text="Send reset link" loading={busy} onPress={() => send(email)} />
        </View>
      )}

      <Spacer />
      <FooterPrompt prompt="Remembered your password?" link="Back to sign in" onPress={backToLogin} />
    </AuthScreen>
  );
}
