import { useState } from 'react';
import { View } from 'react-native';
import { colors } from '@/theme';
import { Button, Card, EmptyState, ErrorState, Grid, KV, Label, Loading, Screen, Stat, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { pct } from '@/lib/format';
import { useDrilldown } from './api';
import { CallLogRow, CallLogSheet } from './CallLogSheet';
import { LineChart, OUTCOME_COLORS, SplitBar } from './charts';
import { useManualRefresh } from './hooks';
import type { DateRange } from './types';
import { dayLabel } from './util';

const FIRST = 12;

/** One campaign's calls for the range: rates, outcomes, daily trend and the latest calls. */
export function CampaignDrilldown({ campaignId, label, range, rangeLabel }: { campaignId: string; label: string; range: DateRange; rangeLabel: string }) {
  const drill = useDrilldown('campaign', campaignId, range);
  const { refreshing, onRefresh } = useManualRefresh(drill.refetch);
  const [openLogId, setOpenLogId] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const d = drill.data;
  const logs = d?.recentLogs ?? [];
  const openLog = openLogId ? logs.find((l) => l.id === openLogId) ?? null : null;
  const answeredOnly = Math.max(0, (d?.outcomes.completed ?? 0) - (d?.outcomes.billable ?? 0));

  return (
    <Screen gap={14} onRefresh={onRefresh} refreshing={refreshing}>
      <TopBar title={label} />
      <T size={14} color={colors.sub}>
        Campaign · {rangeLabel}
      </T>

      {drill.isLoading ? (
        <Loading label="Loading campaign calls" />
      ) : drill.isError || !d ? (
        <ErrorState message={errorMessage(drill.error)} onRetry={() => drill.refetch()} />
      ) : d.summary.calls === 0 ? (
        <EmptyState title="No calls in this range" body="Try a wider range." />
      ) : (
        <>
          <Grid cols={3}>
            <Stat big label="Calls" value={d.summary.calls.toLocaleString('en-US')} />
            <Stat big label="Answer rate" value={pct(d.summary.answerRate)} />
            <Stat big label="Billable rate" value={pct(d.summary.billableRate)} />
          </Grid>

          <Card>
            <T size={16} weight="600" accessibilityRole="header">
              Outcomes
            </T>
            <SplitBar
              summary={`${d.outcomes.billable} billable, ${answeredOnly} answered not billable, ${d.outcomes.missed} missed`}
              parts={[
                { value: d.outcomes.billable, color: OUTCOME_COLORS.billable },
                { value: answeredOnly, color: OUTCOME_COLORS.answered },
                { value: d.outcomes.missed, color: OUTCOME_COLORS.missed },
              ]}
            />
            <View>
              <KV k="Billable" v={d.outcomes.billable} />
              <KV k="Answered, not billable" v={answeredOnly} />
              <KV k="Missed" v={d.outcomes.missed} last />
            </View>
          </Card>

          {d.trend.length > 1 ? (
            <Card>
              <T size={16} weight="600" accessibilityRole="header">
                Calls per day
              </T>
              <LineChart values={d.trend.map((t) => t.calls)} labels={d.trend.map((t) => dayLabel(t.day))} summary={`Calls per day: ${d.trend.map((t) => `${dayLabel(t.day)} ${t.calls}`).join(', ')}`} />
            </Card>
          ) : null}

          <View style={{ gap: 8 }}>
            <Label>Recent calls</Label>
            {logs.length === 0 ? (
              <EmptyState title="No call logs for this range" />
            ) : (
              <>
                <Card gap={0} style={{ paddingVertical: 4 }}>
                  {(all ? logs : logs.slice(0, FIRST)).map((log, i, arr) => (
                    <CallLogRow key={log.id} log={log} showAgent last={i === arr.length - 1} onPress={() => setOpenLogId(log.id)} />
                  ))}
                </Card>
                {logs.length > FIRST && !all ? <Button text={`Show all ${logs.length} calls`} kind="soft" height={48} onPress={() => setAll(true)} /> : null}
                {logs.length >= 50 ? (
                  <T size={13} color={colors.sub}>
                    Showing the 50 most recent calls in this range.
                  </T>
                ) : null}
              </>
            )}
          </View>
        </>
      )}

      <CallLogSheet log={openLog} showAgent onClose={() => setOpenLogId(null)} />
    </Screen>
  );
}
