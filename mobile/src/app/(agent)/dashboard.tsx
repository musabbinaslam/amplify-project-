import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { colors } from '@/theme';
import { ErrorState, Grid, Label, Loading, Pill, Screen, Segmented, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { duration, money } from '@/lib/format';
import { fetchDashboard, type DashboardSummary } from '@/features/shared/queries';
import { ChartLegend, DispositionBreakdown, KpiTile, PERIODS, PairedBars, buildBuckets, dispositionParts, periodRange, trendDelta, type Period } from '@/features/dashboard/parts';
import { LogRow } from '@/features/logs/LogRow';

const card = { padding: 16, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line } as const;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Performance for a period, compared with the period before it. */
export default function Dashboard() {
  const [period, setPeriod] = useState<Period>('This Week');
  const [pulling, setPulling] = useState(false);
  const query = useQuery({
    queryKey: ['dashboard', period],
    queryFn: () => {
      const { start, end } = periodRange(period);
      return fetchDashboard(start, end);
    },
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    refetchInterval: 60_000,
  });

  const refresh = async () => {
    setPulling(true);
    await query.refetch();
    setPulling(false);
  };

  const data = query.data as (DashboardSummary & { truncated?: boolean }) | undefined;
  // While another period loads, the previous numbers stay on screen, dimmed, and the chart keeps its own columns.
  const stale = query.isPlaceholderData;
  const buckets = useMemo(() => (stale ? [] : buildBuckets(period, data?.byDay)), [period, data, stale]);
  const m = data?.metrics;
  const p = data?.prevMetrics;
  const hasCalls = buckets.some((b) => b.calls > 0 || b.sales > 0);
  const dispositionTotal = dispositionParts(data?.dispositions).total;

  return (
    <Screen gap={14} onRefresh={refresh} refreshing={pulling}>
      <TopBar
        title="Dashboard"
        right={
          <View>
            <Pill text="Live Sync" tone="green" dot />
          </View>
        }
      />

      <Segmented options={PERIODS} value={period} onChange={setPeriod} />

      {!data || !m || !p ? (
        query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : (
          <Loading label="Loading dashboard" />
        )
      ) : (
        <View style={{ gap: 14, opacity: stale ? 0.5 : 1 }}>
          <Grid cols={2}>
            <KpiTile label="Calls" value={String(m.totalCalls)} sub={`${m.todayCalls} today`} delta={trendDelta(m.totalCalls, p.totalCalls)} />
            <KpiTile label="Answer Rate" value={`${m.answerRate}%`} sub={`${m.answeredCalls} of ${plural(m.totalCalls, 'call')}`} delta={trendDelta(m.answerRate, p.answerRate)} />
            <KpiTile label="Close Rate" value={`${m.bufferHitRate}%`} sub={plural(m.sales, 'billable call')} delta={trendDelta(m.bufferHitRate, p.bufferHitRate)} />
            <KpiTile label="Spend" value={money(m.spend)} sub={`${duration(m.totalTalkTimeSecs)} talk time`} delta={trendDelta(m.spend, p.spend)} neutral />
          </Grid>
          <T size={13} color={colors.label}>
            Change is measured against the same length of time just before this period.
            {data.truncated ? ' Only the latest 1,000 calls in this period are counted.' : ''}
          </T>

          <View style={[card, { gap: 14 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <T size={16} weight="600" accessibilityRole="header" style={{ flexShrink: 1 }}>
                Calls & Conversions
              </T>
              <ChartLegend />
            </View>
            {stale ? (
              <View style={{ height: 124 }} />
            ) : hasCalls ? (
              <PairedBars buckets={buckets} />
            ) : (
              <T size={14} color={colors.sub} center style={{ paddingVertical: 28 }}>
                No calls in this period yet.
              </T>
            )}
          </View>

          <View style={[card, { gap: 12 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
              <T size={16} weight="600" accessibilityRole="header">
                Dispositions
              </T>
              {dispositionTotal ? (
                <T size={13} color={colors.sub} tabular>
                  {plural(dispositionTotal, 'call')}
                </T>
              ) : null}
            </View>
            {dispositionTotal ? (
              <DispositionBreakdown counts={data.dispositions} />
            ) : (
              <T size={14} color={colors.sub} center style={{ paddingVertical: 16 }}>
                No calls in this period yet.
              </T>
            )}
          </View>

          <View style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 24 }}>
              <Label>Recent calls</Label>
              <Pressable accessibilityRole="link" onPress={() => router.push('/logs')} hitSlop={12}>
                <T size={14} weight="500" color={colors.green}>
                  See call logs
                </T>
              </Pressable>
            </View>
            {data.recentCalls?.length ? (
              data.recentCalls.map((call, i) => (
                <LogRow key={call.id} log={call} last={i === data.recentCalls.length - 1} onPress={() => router.push({ pathname: '/logs/[id]', params: { id: call.id, at: call.createdAt ?? '' } })} />
              ))
            ) : (
              <T size={14} color={colors.sub} style={{ paddingVertical: 16 }}>
                No calls in this period yet.
              </T>
            )}
          </View>
        </View>
      )}
    </Screen>
  );
}
