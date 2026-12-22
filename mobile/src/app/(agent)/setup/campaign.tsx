import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/theme';
import { Button, EmptyState, ErrorState, Loading, Pill, Screen, T } from '@/components/ui';
import { money } from '@/lib/format';
import { useDialer } from '@/store/dialer';
import { useCampaigns } from '@/features/shared/queries';
import { StepHeader } from '@/features/call/parts';

/** Go-live step 2: pick the campaign to receive calls from. */
export default function SetupCampaign() {
  const campaigns = useCampaigns();
  const draft = useDialer((s) => s.draft);
  const current = useDialer((s) => s.campaign);
  const setDraft = useDialer((s) => s.setDraft);
  const selected = draft.campaign ?? current;

  return (
    <Screen
      gap={18}
      onRefresh={() => campaigns.refetch()}
      refreshing={campaigns.isRefetching}
      footer={<Button text="Continue" disabled={!selected} onPress={() => { setDraft({ campaign: selected }); router.push('/setup/states'); }} />}
    >
      <StepHeader step={2} title="Choose your campaign" sub="Select the campaign you'd like to receive calls from." />

      {campaigns.isLoading ? (
        <Loading label="Loading campaigns" />
      ) : campaigns.isError ? (
        <ErrorState message={(campaigns.error as Error).message} onRetry={() => campaigns.refetch()} />
      ) : (campaigns.data ?? []).length === 0 ? (
        <EmptyState title="No campaigns available" body="Your account has no campaigns assigned yet. Contact support to get set up." />
      ) : (
        <View style={{ gap: 10 }}>
          {(campaigns.data ?? []).map((c) => {
            const webOnly = !!c.acaTransferEnabled;
            const off = !!c.paused || !!c.locked || webOnly;
            const on = selected?.id === c.id && !off;
            return (
              <Pressable
                key={c.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: on, disabled: off }}
                accessibilityLabel={`${c.label}, ${money(c.price)} per call, ${c.buffer} second buffer`}
                disabled={off}
                onPress={() => setDraft({ campaign: c })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, backgroundColor: on ? '#111a11' : colors.card, borderWidth: on ? 2 : 1, borderColor: on ? colors.green : colors.line, opacity: off ? 0.55 : 1 }}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <T size={18} weight="600" numberOfLines={1}>
                    {c.label}
                  </T>
                  <T size={14} color={colors.sub} numberOfLines={2}>
                    {c.paused ? c.pauseReason || 'Paused by admin' : webOnly ? 'Transfers need the web dialer' : c.locked ? 'Not available to your account' : `${c.buffer} sec buffer`}
                  </T>
                </View>
                {c.paused ? (
                  <Pill text="Paused" tone="yellow" />
                ) : webOnly ? (
                  <Pill text="Web only" tone="neutral" />
                ) : (
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <T size={18} weight="600" tabular>
                      {money(c.price)}
                    </T>
                    <T size={13} color={colors.sub}>
                      per call
                    </T>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      )}

      <T size={14} color={colors.sub} lh={1.4}>
        The buffer is your window to check the caller's state. Calls that end inside it aren't billed.
      </T>
    </Screen>
  );
}
