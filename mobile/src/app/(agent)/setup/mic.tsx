import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { Check, Mic } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Bubble, Button, Card, Pill, Screen, T } from '@/components/ui';
import { useDialer } from '@/store/dialer';
import { StepHeader } from '@/features/call/parts';
import { useMicLevel } from '@/features/call/useMicLevel';

const BARS = 24;

/** Go-live step 1: confirm the microphone works before taking a paid call. */
export default function SetupMic() {
  const { level, permission, retry, heard } = useMicLevel();
  const setDraft = useDialer((s) => s.setDraft);
  const lit = Math.round((level / 100) * BARS);

  return (
    <Screen
      gap={18}
      footer={
        <Button
          text="Continue"
          disabled={permission !== 'granted'}
          onPress={() => {
            setDraft({ micOk: true });
            router.push('/setup/campaign');
          }}
        />
      }
    >
      <StepHeader step={1} title="Test your microphone" sub="Say something. The meter should move when you talk." />

      <Card gap={14}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T size={12} weight="500" color={colors.label} upper>
            Input level
          </T>
          <T size={15} weight="600" tabular>
            {level}%
          </T>
        </View>
        <View accessibilityLabel={`Input level ${level} percent`} style={{ flexDirection: 'row', gap: 4 }}>
          {Array.from({ length: BARS }, (_, i) => (
            <View key={i} style={{ flex: 1, height: 44, borderRadius: 3, backgroundColor: i < lit ? (i > BARS * 0.8 ? colors.yellow : colors.green) : '#262626' }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: heard ? colors.greenDim : colors.soft, alignItems: 'center', justifyContent: 'center' }}>
            {heard ? <Check size={16} color={colors.green} /> : <Mic size={14} color={colors.sub} />}
          </View>
          <T size={15} color={colors.textDim} style={{ flex: 1 }}>
            {heard ? 'We can hear you clearly.' : 'Waiting to hear you…'}
          </T>
        </View>
      </Card>

      <Card pad={0} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Bubble icon={Mic} tone={permission === 'denied' ? 'red' : 'green'} />
          <View style={{ flex: 1, gap: 2 }}>
            <T size={16} weight="600">
              Microphone access
            </T>
            <T size={14} color={colors.sub}>
              {permission === 'granted' ? 'Allowed for CallsFlow' : permission === 'denied' ? 'Blocked for CallsFlow' : 'Checking…'}
            </T>
          </View>
          {permission === 'granted' ? <Pill text="On" tone="green" /> : permission === 'denied' ? <Pill text="Off" tone="red" /> : null}
        </View>
      </Card>

      {permission === 'denied' ? (
        <Banner
          tone="red"
          text="CallsFlow can’t use the microphone, so you can’t take calls. Allow it in Settings, then come back."
          action={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button text="Open Settings" kind="soft" height={44} onPress={() => Linking.openSettings()} style={{ flex: 1 }} />
              <Button text="Try again" kind="ghost" height={44} onPress={retry} style={{ flex: 1 }} />
            </View>
          }
        />
      ) : null}

      <View style={{ gap: 6 }}>
        <T size={12} weight="500" color={colors.label} upper>
          Call audio
        </T>
        <T size={14} color={colors.sub} lh={1.4}>
          Calls play through the earpiece, or your headset when one is connected. You can switch to speaker during a call from the Speaker button.
        </T>
      </View>
    </Screen>
  );
}
