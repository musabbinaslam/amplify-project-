import { Redirect, Stack, usePathname } from 'expo-router';
import { colors } from '@/theme';
import { canUseAdminApp, isSupport, useAuth } from '@/store/auth';

/** Admin app. Admins see everything; support staff only reach the support desk. */
export default function AdminLayout() {
  const status = useAuth((s) => s.status);
  const profile = useAuth((s) => s.profile);
  const pathname = usePathname();

  if (status !== 'signedIn') return <Redirect href="/login" />;
  if (!canUseAdminApp(profile)) return <Redirect href="/" />;
  if (isSupport(profile) && !pathname.startsWith('/admin/support')) return <Redirect href="/admin/support" />;

  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
