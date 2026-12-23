import { Image, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Clock, Play } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Bubble, Button, Card, Screen, T, TopBar } from '@/components/ui';
import { agencyGate, displayName, personaVerified, useAuth } from '@/store/auth';
import { toast } from '@/store/toast';

/** Platform walkthrough shown on the website's welcome page (frontend/src/pages/WelcomePage.jsx). */
const TUTORIAL_URL = 'https://drive.google.com/file/d/1eTyuk6sAm6XYhC2VhMoJWOwUoqTnHTye/preview';
const CALL_HOURS_LONG = 'Monday – Saturday · 9:00 AM – 7:00 PM EST';

/** First page after sign-up, also reachable from More: tutorial video, call hours, next step. */
export default function Welcome() {
  const user = useAuth((s) => s.user);
  const profile = useAuth((s) => s.profile);
  const firstName = displayName(user, profile).trim().split(/\s+/)[0];
  const gate = agencyGate(profile);
  const verified = personaVerified(profile);

  // No video player ships with the app, so the tutorial opens in the in-app browser.
  const playTutorial = () => WebBrowser.openBrowserAsync(TUTORIAL_URL).catch(() => toast.error('Couldn’t open the video. Check your connection and try again.'));

  return (
    <Screen
      footer={
        gate ? (
          <Button text="Contact support" kind="soft" onPress={() => router.push('/support')} />
        ) : verified ? (
          <Button text="Set up and go live" onPress={() => router.push('/setup/mic')} />
        ) : (
          <Button text="Verify your identity" onPress={() => router.push('/verify')} />
        )
      }
    >
      <TopBar title="Welcome" />
      <View style={{ gap: 4 }}>
        <T size={28} weight="600" lh={1.15} accessibilityRole="header">
          Welcome, {firstName}!
        </T>
        <T size={16} lh={1.4} color={colors.sub}>
          Get started by watching our platform tutorial below.
        </T>
      </View>

      <Card pad={0} gap={0} style={{ overflow: 'hidden' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Play tutorial: How to Use CallsFlow" onPress={playTutorial} style={({ pressed }) => [{ height: 186, backgroundColor: '#1c241c', alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.85 }]}>
          <Image source={require('../../../assets/logo.png')} style={{ position: 'absolute', width: 150, height: 138, opacity: 0.12 }} resizeMode="contain" accessibilityIgnoresInvertColors />
          <View style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' }}>
            <Play size={28} color={colors.onGreen} fill={colors.onGreen} style={{ marginLeft: 3 }} />
          </View>
        </Pressable>
        <View style={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: 16, gap: 4 }}>
          <T size={18} weight="600">
            How to Use CallsFlow
          </T>
          <T size={15} lh={1.4} color={colors.sub}>
            Watch this quick video to learn how to take calls, earn commissions, and maximize your success.
          </T>
        </View>
      </Card>

      <Card pad={0} gap={0} style={{ paddingVertical: 10, paddingHorizontal: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
          <Bubble icon={Clock} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T size={16} weight="600">
              Call Hours
            </T>
            <T size={14} lh={1.35} color={colors.sub} tabular>
              {CALL_HOURS_LONG}
            </T>
          </View>
        </View>
      </Card>

      {gate ? (
        <Banner tone={gate.status === 'pending' ? 'yellow' : 'red'} text={gate.message} />
      ) : !verified ? (
        <Banner tone="yellow" text="One step left before your first call: a quick identity check." />
      ) : null}
    </Screen>
  );
}
