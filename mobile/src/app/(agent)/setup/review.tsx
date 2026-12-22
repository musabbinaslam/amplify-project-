import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { MapPin, Phone, Power, Wallet as WalletIcon } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Bubble, Button, Card, ListRow, Screen, T } from '@/components/ui';
import { cents, money } from '@/lib/format';
import { useAuth } from '@/store/auth';
import { useDialer } from '@/store/dialer';
import { goLive } from '@/services/voice/session';
import { useWallet } from '@/features/shared/queries';
import { StepHeader } from '@/features/call/parts';

const RULES = [
  'Ask for the state within the buffer. Disconnect before it ends if you are not licensed there.',
  "Don't quote prices or plans, or ask for bank details, within the buffer.",
  'Once the buffer passes the call is billable and non-refundable.',
];

function Edit({ to }: { to: '/setup/campaign' | '/setup/states' }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Edit" onPress={() => router.push(to)} style={{ height: 44, justifyContent: 'center', paddingLeft: 8 }}>
      <T size={15} weight="600" color={colors.green}>
        Edit
      </T>
    </Pressable>
  );
}

/** Go-live step 4: confirm campaign, states and balance, then go live. */
export default function SetupReview() {
  const draft = useDialer((s) => s.draft);
  const wallet = useWallet();
  const patchProfile = useAuth((s) => s.patchProfile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const campaign = draft.campaign;
  const states = draft.states;

  if (!campaign || states.length === 0) {
    return (
      <Screen footer={<Button text="Start setup" onPress={() => router.replace('/setup/mic')} />}>
        <StepHeader step={4} title="Review and go live" sub="Pick a campaign and your licensed states first." />
      </Screen>
    );
  }

  const balance = wallet.data?.balance ?? null;
  const priceCents = Math.round(campaign.price * 100);
  const low = balance != null && balance < priceCents;
  const covers = balance != null && priceCents > 0 ? Math.floor(balance / priceCents) : null;
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await goLive(campaign, states);
      // Remember the states for next time; going live does not depend on this.
      patchProfile({ licensedStates: states }).catch(() => {});
      router.dismissTo('/');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      gap={14}
      footer={
        low ? (
          <Button text="Add credits" icon={<WalletIcon size={20} color={colors.onGreen} />} onPress={() => router.push('/wallet')} />
        ) : (
          <Button text="Go live" loading={busy} icon={<Power size={20} color={colors.onGreen} />} onPress={start} />
        )
      }
    >
      <StepHeader step={4} title="Review and go live" sub="Confirm your setup before going live." />

      <Card pad={0} gap={0} style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
        <ListRow lead={<Bubble icon={Phone} />} title={campaign.label} meta={`${money(campaign.price)} per call · ${campaign.buffer}s buffer`} trail={<Edit to="/setup/campaign" />} />
        <ListRow last lead={<Bubble icon={MapPin} />} title={`${states.length} licensed state${states.length === 1 ? '' : 's'}`} meta={states.slice().sort().join(', ')} trail={<Edit to="/setup/states" />} />
      </Card>

      <Card gap={14}>
        <T size={12} weight="500" color={colors.label} upper>
          Call rules
        </T>
        <View style={{ gap: 12 }}>
          {RULES.map((rule, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.avatar, alignItems: 'center', justifyContent: 'center' }}>
                <T size={13} weight="600">
                  {i + 1}
                </T>
              </View>
              <T size={15} color="#e4e2e2" lh={1.4} style={{ flex: 1 }}>
                {rule}
              </T>
            </View>
          ))}
        </View>
      </Card>

      {low ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: '#1f1310', borderWidth: 1, borderColor: 'rgba(255,115,81,0.3)' }}>
          <Bubble icon={WalletIcon} tone="red" size={36} iconSize={16} />
          <View style={{ flex: 1, gap: 2 }}>
            <T size={16} weight="600">
              Insufficient credits
            </T>
            <T size={14} color={colors.textDim} lh={1.35}>
              Your balance of {cents(balance)} is below one {money(campaign.price)} call.
            </T>
          </View>
        </View>
      ) : balance != null ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: '#111a11', borderWidth: 1, borderColor: 'rgba(37,244,37,0.28)' }}>
          <Bubble icon={WalletIcon} size={36} iconSize={16} />
          <T size={15} lh={1.35} style={{ flex: 1 }}>
            Wallet balance {cents(balance)} covers about {covers} call{covers === 1 ? '' : 's'}.
          </T>
        </View>
      ) : null}

      {error ? <Banner tone="red" text={error} /> : null}
    </Screen>
  );
}
