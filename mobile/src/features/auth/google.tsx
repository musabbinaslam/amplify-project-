import { useEffect, useRef, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import Svg, { Path } from 'react-native-svg';
import { Button } from '@/components/ui';
import { DEMO, googleClientIds, googleSignInConfigured } from '@/lib/config';
import { authErrorMessage } from '@/lib/firebase';
import { useAuth } from '@/store/auth';
import { OrDivider } from './parts';

// Closes the sign-in popup on web when Google redirects back. Does nothing on iOS and Android.
WebBrowser.maybeCompleteAuthSession();

type Mode = 'login' | 'signup';

type Handlers = {
  /** Runs after Firebase accepted the Google account. The button stays busy until it settles. */
  onSignedIn: (result: { isNewUser: boolean }) => void | Promise<void>;
  onError: (message: string, code?: string) => void;
};

/** How long to wait for Google's token after the browser closed before giving up. */
const EXCHANGE_TIMEOUT_MS = 30_000;

/**
 * Google sign-in with expo-auth-session. The browser returns a code, the hook
 * swaps it for an ID token, and Firebase signs in with that token.
 * Only mount this when `googleSignInConfigured` is true: the hook throws without a client ID.
 */
export function useGoogleSignIn(mode: Mode, handlers: Handlers) {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    iosClientId: googleClientIds.ios || undefined,
    androidClientId: googleClientIds.android || undefined,
    webClientId: googleClientIds.web || undefined,
    selectAccount: true,
  });
  const [busy, setBusy] = useState(false);
  // 'exchange' = the browser closed with a code and the ID token has not arrived yet.
  const phase = useRef<'idle' | 'prompt' | 'exchange' | 'signin'>('idle');
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ mode, handlers });
  useEffect(() => {
    latest.current = { mode, handlers };
  });
  useEffect(() => () => void (watchdog.current && clearTimeout(watchdog.current)), []);

  useEffect(() => {
    if (!response || phase.current === 'idle' || phase.current === 'signin') return;
    if (watchdog.current) clearTimeout(watchdog.current);
    const { mode: currentMode, handlers: h } = latest.current;
    const stop = () => {
      phase.current = 'idle';
      setBusy(false);
    };
    if (response.type !== 'success') {
      if (response.type === 'error') h.onError(response.error?.message || 'Google sign-in failed. Try again.');
      stop();
      return;
    }
    const idToken = response.params?.id_token || response.authentication?.idToken;
    if (!idToken) {
      h.onError('Google didn’t return a sign-in token. Try again.');
      stop();
      return;
    }
    phase.current = 'signin';
    (async () => {
      try {
        const result = await useAuth.getState().signInWithGoogle(idToken, currentMode);
        await h.onSignedIn(result);
      } catch (err) {
        h.onError(authErrorMessage(err), (err as { code?: string })?.code);
      } finally {
        stop();
      }
    })();
  }, [response]);

  const start = async () => {
    if (busy || !request) return;
    setBusy(true);
    phase.current = 'prompt';
    try {
      const result = await promptAsync();
      if (phase.current !== 'prompt') return; // the response effect already took over
      if (result.type !== 'success') {
        // Closed or cancelled by the user: nothing to report.
        if (result.type === 'error') latest.current.handlers.onError(result.error?.message || 'Google sign-in failed. Try again.');
        phase.current = 'idle';
        setBusy(false);
        return;
      }
      phase.current = 'exchange';
      watchdog.current = setTimeout(() => {
        if (phase.current !== 'exchange') return;
        phase.current = 'idle';
        setBusy(false);
        latest.current.handlers.onError('Google sign-in didn’t finish. Check your connection and try again.');
      }, EXCHANGE_TIMEOUT_MS);
    } catch {
      phase.current = 'idle';
      setBusy(false);
      latest.current.handlers.onError('Couldn’t open Google sign-in. Try again.');
    }
  };

  return { ready: Boolean(request), busy, start };
}

function GoogleIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
      <Path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <Path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
      <Path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </Svg>
  );
}

type SectionProps = Handlers & { mode: Mode; disabled?: boolean; onBusyChange?: (busy: boolean) => void };

function GoogleButton({ mode, disabled, onBusyChange, onSignedIn, onError }: SectionProps) {
  const { ready, busy, start } = useGoogleSignIn(mode, { onSignedIn, onError });
  const report = useRef(onBusyChange);
  useEffect(() => {
    report.current = onBusyChange;
  });
  useEffect(() => {
    report.current?.(busy);
  }, [busy]);
  return (
    <>
      <Button text="Continue with Google" kind="ghost" icon={<GoogleIcon />} loading={busy} disabled={disabled || !ready} onPress={start} />
      <OrDivider />
    </>
  );
}

/**
 * "Continue with Google" plus the "or" divider. Renders nothing when this build
 * has no Google client ID for the platform, so users never see a button that cannot work.
 */
export function GoogleSection(props: SectionProps) {
  if (!googleSignInConfigured || DEMO) return null;
  return <GoogleButton {...props} />;
}
