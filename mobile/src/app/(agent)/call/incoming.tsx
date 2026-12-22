import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Phone, PhoneOff } from 'lucide-react-native';
import { colors } from '@/theme';
import { T } from '@/components/ui';
import { money, timer } from '@/lib/format';
import { useDialer } from '@/store/dialer';
import { acceptCall, rejectCall } from '@/services/voice/session';
import { PulseRings, callSubtitle, callTitle, useElapsed } from '@/features/call/parts';

/** Full-screen incoming call. The root layout leaves this screen when the ring ends. */
export default function IncomingCall() {
  const insets = useSafeAreaInsets();
  const incoming = useDialer((s) => s.incoming);
  const campaign = useDialer((s) => s.campaign);
  const ringing = useElapsed(incoming?.receivedAt);

  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  }, []);

  if (!incoming) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  const tiles: [string, string][] = [
    ['Campaign', campaign?.label ?? '—'],
    ['Price', campaign ? `${money(campaign.price)} / call` : '—'],
    ['Buffer', campaign ? `${campaign.buffer} sec` : '—'],
  ];

  return (
    <View style={{ flex: 1, backgroundColor: '#0e0e0e' }}>
      <View pointerEvents="none" style={{ position: 'absolute', top: -120, left: -60, right: -60, height: 620, borderRadius: 400, backgroundColor: '#143014', opacity: 0.55 }} />
      <View style={{ flex: 1, paddingTop: insets.top + 16, paddingHorizontal: 24, paddingBottom: Math.max(insets.bottom, 16) + 24, alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', height: 32 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.greenDim }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.green }} />
            <T size={14} weight="600" color={colors.green}>
              Incoming call
            </T>
          </View>
          <T size={15} weight="500" color="#c9c7c7" tabular>
            Ringing {timer(ringing)}
          </T>
        </View>

        <View style={{ alignItems: 'center', gap: 10 }}>
          <View style={{ paddingVertical: 34 }}>
            <PulseRings size={144} count={3}>
              <View style={{ width: 144, height: 144, borderRadius: 72, backgroundColor: colors.track, borderWidth: 2, borderColor: colors.green, alignItems: 'center', justifyContent: 'center' }}>
                <Phone size={56} color={colors.green} />
              </View>
            </PulseRings>
          </View>
          <T size={34} weight="600" center lh={1.1} accessibilityRole="header">
            {callTitle(campaign?.label, incoming.lead)}
          </T>
          <T size={18} color="#e4e2e2" center>
            {callSubtitle(incoming.from, incoming.lead)}
          </T>
          <T size={15} color={colors.sub} center>
            Consumer-initiated · exclusive to you
          </T>
        </View>

        <View style={{ alignSelf: 'stretch', gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {tiles.map(([label, value]) => (
              <View key={label} style={{ flex: 1, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.06)', gap: 2 }}>
                <T size={12} color={colors.sub}>
                  {label}
                </T>
                <T size={15} weight="600" numberOfLines={1} adjustsFontSizeToFit>
                  {value}
                </T>
              </View>
            ))}
          </View>
          <T size={14} color={colors.sub} center>
            You're only billed if the call runs past the buffer.
          </T>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: 28 }}>
          <RoundAction label="Decline" bg={colors.redButton} onPress={rejectCall} icon={<PhoneOff size={30} color={colors.text} />} />
          <RoundAction label="Answer" bg={colors.green} onPress={acceptCall} icon={<Phone size={30} color={colors.onGreen} />} />
        </View>
      </View>
    </View>
  );
}

function RoundAction({ label, bg, icon, onPress }: { label: string; bg: string; icon: React.ReactNode; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} call`} onPress={onPress} style={({ pressed }) => ({ alignItems: 'center', gap: 10, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <T size={15} weight="500">
        {label}
      </T>
    </Pressable>
  );
}
