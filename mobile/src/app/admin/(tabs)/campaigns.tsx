import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Megaphone, Plus } from 'lucide-react-native';
import { colors } from '@/theme';
import { EmptyState, ErrorState, Loading, Screen, Switch, T, confirm } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { money } from '@/lib/format';
import { toast } from '@/store/toast';
import { setCampaignPaused, useCampaignControls, useOverview } from '@/features/admin/core/api';
import { useManualRefresh } from '@/features/admin/core/hooks';
import { IconButton, PageTitle } from '@/features/admin/core/parts';
import { ReasonSheet } from '@/features/admin/core/ReasonSheet';
import type { AdminCampaign } from '@/features/admin/core/types';

/** Campaign list with price, buffer, live agents and the pause switch. */
export default function AdminCampaigns() {
  const overview = useOverview();
  const controls = useCampaignControls();
  const { refreshing, onRefresh } = useManualRefresh(overview.refetch, controls.refetch);
  const [pausing, setPausing] = useState<AdminCampaign | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const campaigns = overview.data?.campaigns ?? [];
  const liveOn = (id: string) => Number(overview.data?.byCampaign?.[id] ?? 0);

  const resume = async (c: AdminCampaign) => {
    if (!(await confirm(`Resume ${c.label}?`, 'Agents will be able to go live on it again right away.', 'Resume'))) return;
    setBusyId(c.id);
    try {
      await setCampaignPaused(c.id, false, '');
      toast.success(`${c.label} resumed.`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Screen bottomInset={false} gap={14} onRefresh={onRefresh} refreshing={refreshing}>
      <PageTitle title="Campaigns" right={<IconButton icon={Plus} label="Add campaign" filled onPress={() => router.push('/admin/campaigns/new')} />} />

      {overview.isLoading ? (
        <Loading label="Loading campaigns" />
      ) : overview.isError || !overview.data ? (
        <ErrorState message={errorMessage(overview.error)} onRetry={() => overview.refetch()} />
      ) : campaigns.length === 0 ? (
        <EmptyState icon={Megaphone} title="No campaigns yet" body="Add a campaign to start routing calls." />
      ) : (
        <View style={{ gap: 10 }}>
          {campaigns.map((c) => {
            const control = controls.data?.[c.id];
            // Either source can carry the pause, like the website.
            const paused = Boolean(control?.paused || c.paused);
            const reason = control?.reason || c.pauseReason || '';
            const live = liveOn(c.id);
            return (
              <View key={c.id} style={{ paddingVertical: 12, paddingHorizontal: 16, gap: 8, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${c.label}`}
                    onPress={() => router.push({ pathname: '/admin/campaigns/[id]', params: { id: c.id } })}
                    style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', gap: 2, paddingVertical: 4, opacity: pressed ? 0.7 : 1 })}
                  >
                    <T size={17} weight="600" numberOfLines={1}>
                      {c.label}
                    </T>
                    <T size={13} color={colors.sub} numberOfLines={1}>
                      {c.id}
                    </T>
                  </Pressable>
                  <Switch value={!paused} label={`${c.label} active`} disabled={busyId === c.id} onChange={(active) => (active ? void resume(c) : setPausing(c))} />
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 }}>
                  <T size={14} weight="600" tabular>
                    {money(c.price)} / call
                  </T>
                  <T size={14} color={colors.textDim}>
                    ·
                  </T>
                  <T size={14} color={colors.textDim}>
                    {c.isRaw ? 'Bills on connect' : `${c.buffer}s buffer`}
                  </T>
                  <T size={14} color={colors.textDim}>
                    ·
                  </T>
                  <T size={14} color={colors.textDim} tabular>
                    {live} live
                  </T>
                  <T size={14} weight="600" color={paused ? colors.yellow : colors.green}>
                    {paused ? 'Paused' : 'Active'}
                  </T>
                </View>
                {paused && reason ? (
                  <T size={13} color={colors.sub} lh={1.35}>
                    Reason: {reason}
                  </T>
                ) : null}
              </View>
            );
          })}
        </View>
      )}

      <T size={14} color={colors.sub} lh={1.4}>
        Paused campaigns show “Paused by admin” to agents and can’t be selected. Pausing also takes agents who are live on that campaign offline.
      </T>

      <ReasonSheet
        visible={Boolean(pausing)}
        onClose={() => setPausing(null)}
        title={`Pause ${pausing?.label ?? 'campaign'}`}
        body={
          pausing && liveOn(pausing.id) > 0
            ? `${liveOn(pausing.id)} agent${liveOn(pausing.id) === 1 ? ' is' : 's are'} live on this campaign and will be taken offline and notified.`
            : 'Agents will not be able to go live on this campaign until you resume it.'
        }
        label="Pause reason"
        placeholder="Reason shown to admins and operators"
        maxLength={280}
        confirmText="Pause campaign"
        danger
        onSubmit={async (reason) => {
          if (!pausing) return;
          await setCampaignPaused(pausing.id, true, reason);
          toast.success(`${pausing.label} paused.`);
        }}
      />
    </Screen>
  );
}
