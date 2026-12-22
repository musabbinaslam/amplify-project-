import { useMemo, useState, type ComponentType } from 'react';
import { Pressable, View } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { CircleDollarSign, Flag, TrendingDown } from 'lucide-react-native';
import { colors, type Tone } from '@/theme';
import { Banner, Bubble, Button, Card, ErrorState, Grid, Label, Loading, Pill, Screen, Segmented, Stat, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { money, pct } from '@/lib/format';
import { CONTEST_COUNT_CAP, useAnalyticsBundle, useCampaignControls, useOverview, usePendingCount, useRefetchOnFocus, useSignupAnalytics } from '@/features/admin/core/api';
import { useManualRefresh } from '@/features/admin/core/hooks';
import { AdminTag, PageTitle } from '@/features/admin/core/parts';
import { easternRange } from '@/features/admin/core/util';

type Period = 'today' | '7d' | '30d';
const PERIODS = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
] as const;
const PERIOD_DAYS: Record<Period, number> = { today: 1, '7d': 7, '30d': 30 };
const PERIOD_TITLE: Record<Period, string> = { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days' };

const count = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('en-US'));

/** Admin home: who is live, what needs a decision, and the day's numbers (Eastern time, like the website). */
export default function AdminOverview() {
  const focused = useIsFocused();
  const [period, setPeriod] = useState<Period>('today');
  const range = useMemo(() => easternRange(PERIOD_DAYS[period]), [period]);

  const overview = useOverview(focused ? 15_000 : false);
  const controls = useCampaignControls();
  const bundle = useAnalyticsBundle(range);
  const signups = useSignupAnalytics(range);
  const contests = usePendingCount('contests');
  const suspicious = usePendingCount('suspicious');
  const aiFlags = usePendingCount('ai-flags');

  const { refreshing, onRefresh } = useManualRefresh(overview.refetch, controls.refetch, bundle.refetch, signups.refetch, contests.refetch, suspicious.refetch, aiFlags.refetch);
  useRefetchOnFocus(() => {
    void contests.refetch();
    void suspicious.refetch();
    void aiFlags.refetch();
    void controls.refetch();
  });

  const data = overview.data;
  const summary = bundle.data?.summary;
  const pausedCampaigns = (data?.campaigns ?? []).filter((c) => controls.data?.[c.id]?.paused || c.paused);

  return (
    <Screen bottomInset={false} onRefresh={onRefresh} refreshing={refreshing}>
      <PageTitle title="Control center" right={<AdminTag />} sub="Operations, agents and configuration." />

      {overview.isLoading ? (
        <Loading label="Loading live numbers" />
      ) : overview.isError || !data ? (
        <ErrorState message={errorMessage(overview.error)} onRetry={() => overview.refetch()} />
      ) : (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Label>Live now</Label>
            <Pill text="Auto-refresh" tone="green" dot />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Open live operations" onPress={() => router.push('/admin/live')} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
            <Grid cols={3}>
              <Stat big label="Live agents" value={count(data.totalAgents)} />
              <Stat big label="Available" value={count(data.pool?.available?.length ?? 0)} color={colors.green} />
              <Stat big label="Live calls" value={count(data.liveCalls?.length ?? 0)} />
            </Grid>
          </Pressable>
        </Card>
      )}

      {pausedCampaigns.length > 0 ? (
        <Banner
          tone="yellow"
          text={pausedCampaigns.length === 1 ? `${pausedCampaigns[0].label} is paused. Agents cannot go live on it.` : `${pausedCampaigns.length} campaigns are paused. Agents cannot go live on them.`}
          action={<Button text="Open campaigns" kind="soft" height={44} onPress={() => router.push('/admin/campaigns')} />}
        />
      ) : null}

      <View style={{ gap: 8 }}>
        <Label>Needs attention</Label>
        <Grid cols={3}>
          <AttentionTile icon={CircleDollarSign} tone="yellow" label="Charge contests" value={contests.data} cap={CONTEST_COUNT_CAP} failed={contests.isError} onPress={() => router.push('/admin/contests')} />
          <AttentionTile icon={TrendingDown} tone="red" label="Suspicious drops" value={suspicious.data} failed={suspicious.isError} onPress={() => router.push('/admin/suspicious')} />
          <AttentionTile icon={Flag} tone="yellow" label="AI flags" value={aiFlags.data} failed={aiFlags.isError} onPress={() => router.push('/admin/ai-flags')} />
        </Grid>
      </View>

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Label>{PERIOD_TITLE[period]} · ET</Label>
          <Pressable accessibilityRole="link" onPress={() => router.push('/admin/analytics')} style={{ minHeight: 44, justifyContent: 'center', paddingLeft: 12 }}>
            <T size={14} weight="600" color={colors.green}>
              Open analytics
            </T>
          </Pressable>
        </View>
        <Segmented options={PERIODS} value={period} onChange={setPeriod} />
        {bundle.isError ? (
          <ErrorState message={errorMessage(bundle.error)} onRetry={() => bundle.refetch()} />
        ) : (
          <>
            <Grid cols={3}>
              <Stat big label="Calls" value={count(summary?.totalCalls)} />
              <Stat big label="Answer" value={summary ? pct(summary.answerRate) : '—'} />
              <Stat big label="Billable" value={summary ? pct(summary.billableRate) : '—'} />
            </Grid>
            <Grid cols={2}>
              <Stat big label="Cost" value={summary ? money(summary.totalCost) : '—'} />
              {/* The signup endpoint is per period. If it fails, fall back to the all-time account total and say so. */}
              {signups.isError && data ? <Stat big label="Total signups (all time)" value={count(data.totalSignups)} /> : <Stat big label="New signups" value={count(signups.data?.summary?.signups)} />}
            </Grid>
            {data && !signups.isError ? (
              <T size={13} color={colors.sub}>
                {count(data.totalSignups)} accounts in total.
              </T>
            ) : null}
          </>
        )}
      </View>
    </Screen>
  );
}

type TileProps = { icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }>; tone: Tone; label: string; value: number | undefined; cap?: number; failed: boolean; onPress: () => void };

function AttentionTile({ icon, tone, label, value, cap, failed, onPress }: TileProps) {
  const text = failed || value == null ? '—' : cap && value >= cap ? `${cap}+` : String(value);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${failed ? 'count unavailable' : text}`}
      onPress={onPress}
      style={({ pressed }) => ({ padding: 12, gap: 6, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, minHeight: 116, opacity: pressed ? 0.75 : 1 })}
    >
      <Bubble icon={icon} tone={value ? tone : 'neutral'} size={32} iconSize={16} />
      <T size={24} weight="600" tabular>
        {text}
      </T>
      <T size={13} color={colors.sub} numberOfLines={2}>
        {label}
      </T>
    </Pressable>
  );
}
