import { Redirect, Stack, usePathname } from 'expo-router';
import { colors } from '@/theme';
import { isSupport, needsTerms, onboardingCompleted, useAuth } from '@/store/auth';
import { resolveMode, useAppMode } from '@/store/appMode';
import { useDialer } from '@/store/dialer';

/**
 * Agent app. Gates, in the same order as the website:
 * signed in → signup finished → current terms accepted → (support staff go to the desk).
 */
export default function AgentLayout() {
  const status = useAuth((s) => s.status);
  const profile = useAuth((s) => s.profile);
  const pathname = usePathname();
  const mode = useAppMode((s) => s.mode);
  const callState = useDialer((s) => s.callState);

  if (status !== 'signedIn') return <Redirect href="/login" />;
  if (!onboardingCompleted(profile)) return <Redirect href="/signup/profile" />;
  if (needsTerms(profile) && pathname !== '/terms') return <Redirect href="/terms" />;
  if (isSupport(profile)) return <Redirect href="/admin/support" />;
  // Admins open the admin app unless they chose the agent app (never pulled away mid-session).
  if (callState === 'offline' && resolveMode(profile, mode) === 'admin') return <Redirect href="/admin" />;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="call/incoming" options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="call/active" options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
      <Stack.Screen name="call/disposition" options={{ presentation: 'fullScreenModal', animation: 'fade', gestureEnabled: false }} />
    </Stack>
  );
}
