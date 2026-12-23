import { useEffect } from 'react';
import { View } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts, Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold } from '@expo-google-fonts/outfit';
import { colors } from '@/theme';
import { ToastHost } from '@/components/ui';
import { queryClient } from '@/lib/queryClient';
import { useAuth } from '@/store/auth';
import { useDialer } from '@/store/dialer';
import { useAppMode } from '@/store/appMode';
import { startAppSocket, stopAppSocket } from '@/services/appSocket';
import { startVoiceSession, stopVoiceSession } from '@/services/voice/session';

void SplashScreen.preventAutoHideAsync().catch(() => {});

/** Moves the app to the right call screen whenever the call state changes, from anywhere. */
function CallRouter() {
  const callState = useDialer((s) => s.callState);
  const pathname = usePathname();
  useEffect(() => {
    const onCallScreen = pathname.startsWith('/call/');
    if (callState === 'ringing' && pathname !== '/call/incoming') router.push('/call/incoming');
    else if (callState === 'active' && pathname !== '/call/active') (onCallScreen ? router.replace : router.push)('/call/active');
    else if (callState === 'wrapup' && pathname !== '/call/disposition') (onCallScreen ? router.replace : router.push)('/call/disposition');
    else if ((callState === 'idle' || callState === 'offline') && onCallScreen) {
      if (router.canGoBack()) router.back();
      else router.replace('/');
    }
  }, [callState, pathname]);
  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold, Outfit_700Bold });
  const status = useAuth((s) => s.status);
  const uid = useAuth((s) => s.user?.uid ?? null);
  const init = useAuth((s) => s.init);

  const modeLoaded = useAppMode((s) => s.loaded);

  useEffect(() => init(), [init]);
  useEffect(() => void useAppMode.getState().load(), []);

  useEffect(() => {
    if (status !== 'signedIn' || !uid) return;
    startAppSocket(uid);
    startVoiceSession(uid);
    return () => {
      stopVoiceSession();
      stopAppSocket();
    };
  }, [status, uid]);

  const ready = (fontsLoaded || !!fontError) && status !== 'loading' && modeLoaded;
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }} />
          {status === 'signedIn' ? <CallRouter /> : null}
          <ToastHost />
        </View>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
