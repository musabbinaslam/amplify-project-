import { Redirect, Stack, usePathname } from 'expo-router';
import { colors } from '@/theme';
import { onboardingCompleted, useAuth } from '@/store/auth';

/** Signed-out screens. A signed-in user who has finished signup is sent into the app. */
export default function AuthLayout() {
  const status = useAuth((s) => s.status);
  const profile = useAuth((s) => s.profile);
  const pathname = usePathname();
  const finishingSignup = pathname.startsWith('/signup');
  if (status === 'signedIn' && onboardingCompleted(profile) && !finishingSignup) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
