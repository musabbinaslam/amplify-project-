import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { UserPlus } from 'lucide-react-native';
import { colors } from '@/theme';
import { Card, EmptyState, ErrorState, Grid, KV, Loading, Screen, Segmented, Stat, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { deviceTimeZone, money, pct } from '@/lib/format';
import { AnalyticsBreakdown } from '@/features/admin/core/AnalyticsBreakdown';
import { useAnalyticsBundle, useSignupAnalytics } from '@/features/admin/core/api';
import { CampaignDrilldown } from '@/features/admin/core/CampaignDrilldown';
import { LineChart, OUTCOME_COLORS, SplitBar, StackedBars } from '@/features/admin/core/charts';
import { useManualRefresh } from '@/features/admin/core/hooks';
import { BarRow, Legend } from '@/features/admin/core/parts';
import type { RangeKey } from '@/features/admin/core/types';
import { RANGE_LABELS, dayLabel, isRangeKey, rangeFor } from '@/features/admin/core/util';

const RANGES = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
] as const;

const whole = (n: number | undefined) => Number(n ?? 0).toLocaleString('en-US');
const share = (part: number, total: number) => `${total ? Math.round((part / total) * 100) : 0}%`;

/**
 * Analytics. With a `campaign` param (pushed from the breakdown) the same route
 * shows that campaign's drill-down, so the back button returns to the report.
 */
export default function AdminAnalytics() {
  const params = useLocalSearchParams<{ campaign?: string; label?: string; range?: string }>();
  const initial: RangeKey = isRangeKey(params.range) ? params.range : '7d';
  if (params.campaign) return <CampaignDrilldown campaignId={params.campaign} label={params.label || params.campaign} range={rangeFor(initial)} rangeLabel={RANGE_LABELS[initial]} />;
  return <Report initial={initial} />;
}

function Report({ initial }: { initial: RangeKey }) {
  const [rangeKey, setRangeKey] = useState<RangeKey>(initial);
  const range = useMemo(() => rangeFor(rangeKey), [rangeKey]);
  const bundle = useAnalyticsBundle(range);
  const signups = useSignupAnalytics(range);
  const { refreshing, onRefresh } = useManualRefresh(bundle.refetch, signups.refetch);

  const data = bundle.data;
  const s = data?.summary;
  const days = useMemo(() => data?.byDay ?? [], [data]);

  const total = Number(s?.totalCalls ?? 0);
  // Older aggregates only carry the rates, so rebuild the counts from them when needed.
  const answered = Number.isFinite(Number(s?.answeredCalls)) ? Number(s?.answeredCalls) : Math.round((s?.answerRate ?? 0) * total);
  const billable = Number.isFinite(Number(s?.billableCalls)) ? Number(s?.billableCalls) : Math.round((s?.billableRate ?? 0) * total);
  const missed = Number.isFinite(Number(s?.missedCalls)) ? Number(s?.missedCalls) : Math.max(0, total - answered);
  const answeredOnly = Math.max(0, answered - billable);
  const cost = Number(s?.totalCost ?? 0);
  const perDay = total / Math.max(1, days.length);

  const stacked = useMemo(
    () =>
      days.map((d) => {
        const b = Number(d.billableCalls ?? 0);
        const a = Number(d.answeredCalls ?? 0);
        return {
          label: dayLabel(d.day),
          parts: [
            { value: b, color: OUTCOME_COLORS.billable },
            { value: Math.max(0, a - b), color: OUTCOME_COLORS.answered },
            { value: Number(d.missedCalls ?? Math.max(0, d.totalCalls - a)), color: OUTCOME_COLORS.missed },
          ],
        };
      }),
    [days],
  );
  const topCampaigns = useMemo(() => [...(data?.campaigns ?? [])].filter((c) => c.totalCost > 0).sort((a, b) => b.totalCost - a.totalCost).slice(0, 5), [data]);
  const topSpend = Math.max(1, ...topCampaigns.map((c) => c.totalCost));
  const sg = signups.data;

  return (
    <Screen gap={12} onRefresh={onRefresh} refreshing={refreshing}>
      <TopBar title="Analytics" />
      <Segmented options={RANGES} value={rangeKey === '90d' ? '7d' : rangeKey} onChange={setRangeKey} />
      <T size={13} color={colors.sub}>
        {range.from === range.to ? range.from : `${range.from} to ${range.to}`} · {deviceTimeZone()}
        {bundle.isFetching && !bundle.isLoading ? ' · updating…' : ''}
      </T>

      {bundle.isLoading ? (
        <Loading label="Loading analytics" />
      ) : bundle.isError || !data ? (
        <ErrorState message={errorMessage(bundle.error)} onRetry={() => bundle.refetch()} />
      ) : (
        <>
          <Grid cols={3}>
            <Stat big label="Total calls" value={whole(total)} />
            <Stat big label="Answer rate" value={pct(s?.answerRate)} />
            <Stat big label="Billable rate" value={pct(s?.billableRate)} />
          </Grid>
          <Grid cols={2}>
            <Stat big label="Total spend" value={money(cost)} />
            <Stat big label="New signups" value={signups.isError ? '—' : signups.isLoading ? '…' : whole(sg?.summary.signups)} />
          </Grid>
          <T size={13} color={colors.sub} lh={1.4}>
            {perDay.toFixed(perDay < 10 ? 1 : 0)} calls per day on average
            {billable > 0 ? ` · ${money(cost / billable, { cents: true })} per billable call` : ''}
            {sg && !signups.isError ? ` · ${sg.summary.spendingAgents} new agent${sg.summary.spendingAgents === 1 ? '' : 's'} started spending` : ''}
          </T>

          {total === 0 ? (
            <EmptyState title="No calls in this range" body="Try a wider range." />
          ) : (
            <>
              <Card>
                <T size={16} weight="600" accessibilityRole="header">
                  Call trends
                </T>
                {stacked.length > 1 ? (
                  <StackedBars data={stacked} height={110} summary={`Calls per day. ${days.map((d) => `${dayLabel(d.day)}: ${d.totalCalls}`).join(', ')}`} />
                ) : (
                  <SplitBar
                    summary={`${billable} billable, ${answeredOnly} answered not billable, ${missed} missed`}
                    parts={[
                      { value: billable, color: OUTCOME_COLORS.billable },
                      { value: answeredOnly, color: OUTCOME_COLORS.answered },
                      { value: missed, color: OUTCOME_COLORS.missed },
                    ]}
                  />
                )}
                <Legend
                  items={[
                    { color: OUTCOME_COLORS.billable, label: 'Billable' },
                    { color: OUTCOME_COLORS.answered, label: 'Answered, not billable' },
                    { color: OUTCOME_COLORS.missed, label: 'Missed' },
                  ]}
                />
                <View>
                  <KV k="Billable" v={`${whole(billable)} · ${share(billable, total)}`} />
                  <KV k="Answered, not billable" v={`${whole(answeredOnly)} · ${share(answeredOnly, total)}`} />
                  <KV k="Missed" v={`${whole(missed)} · ${share(missed, total)}`} last />
                </View>
              </Card>

              {days.length > 1 ? (
                <Card>
                  <T size={16} weight="600" accessibilityRole="header">
                    Spend per day
                  </T>
                  <LineChart values={days.map((d) => Number(d.totalCost ?? 0))} labels={days.map((d) => dayLabel(d.day))} summary={`Spend per day. ${days.map((d) => `${dayLabel(d.day)}: ${money(d.totalCost)}`).join(', ')}`} />
                </Card>
              ) : null}

              <Card>
                <T size={16} weight="600" accessibilityRole="header">
                  Top campaigns by spend
                </T>
                {topCampaigns.length === 0 ? (
                  <T size={14} color={colors.sub}>
                    No campaign spend in this range.
                  </T>
                ) : (
                  <View style={{ gap: 4 }}>
                    {topCampaigns.map((c) => (
                      <BarRow
                        key={c.campaign}
                        label={c.campaignLabel || c.campaign}
                        value={money(c.totalCost)}
                        pct={(c.totalCost / topSpend) * 100}
                        onPress={() => router.push({ pathname: '/admin/analytics', params: { campaign: c.campaign, label: c.campaignLabel || c.campaign, range: rangeKey } })}
                      />
                    ))}
                  </View>
                )}
              </Card>
            </>
          )}

          <Card>
            <T size={16} weight="600" accessibilityRole="header">
              Signups by vertical
            </T>
            {signups.isLoading ? (
              <Loading label="Loading signups" />
            ) : signups.isError || !sg ? (
              <ErrorState message={errorMessage(signups.error)} onRetry={() => signups.refetch()} />
            ) : sg.summary.signups === 0 ? (
              <EmptyState icon={UserPlus} title="No new signups in this range" body="Try a wider range." />
            ) : (
              <>
                <Grid cols={3}>
                  <Stat label="Signups" value={whole(sg.summary.signups)} />
                  <Stat label="Revenue" value={money(sg.summary.revenue)} />
                  <Stat label="Per signup" value={money(sg.summary.revenuePerSignup)} />
                </Grid>
                <View style={{ gap: 8 }}>
                  {sg.verticals.map((v) => (
                    <View key={v.vertical} style={{ gap: 2 }}>
                      <BarRow label={v.vertical} value={`${v.signups}`} pct={Math.max(2, v.share * 100)} color={colors.cyan} />
                      <T size={13} color={colors.sub} tabular>
                        {v.spendingAgents} spending · {pct(v.conversionRate)} conversion · {money(v.revenue)} revenue
                      </T>
                    </View>
                  ))}
                </View>
                <T size={13} color={colors.sub} lh={1.4}>
                  Signup = onboarding completed in this range. Revenue = call spend by those new agents in the same range. Agents who picked more than one vertical are counted in each.
                  {sg.meta?.truncated ? ' Showing the first 5,000 signups only.' : ''}
                </T>
              </>
            )}
          </Card>

          <AnalyticsBreakdown campaigns={data.campaigns ?? []} agents={data.agents ?? []} rangeKey={rangeKey} />
        </>
      )}
    </Screen>
  );
}
