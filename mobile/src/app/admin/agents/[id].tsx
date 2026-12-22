import { useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Copy, PhoneCall } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, Banner, Bars, Button, Card, EmptyState, ErrorState, Grid, KV, Label, Loading, Pill, Screen, Stat, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { cents, clock, dateOnly, money, pct, phone as formatPhone } from '@/lib/format';
import { toast } from '@/store/toast';
import { AgentActions } from '@/features/admin/core/AgentActions';
import { useAgentsDirectory, useDrilldown, useOverview } from '@/features/admin/core/api';
import { CallLogRow, CallLogSheet, copyText } from '@/features/admin/core/CallLogSheet';
import { useManualRefresh } from '@/features/admin/core/hooks';
import { ChipRow, FilterChip } from '@/features/admin/core/parts';
import type { RangeKey } from '@/features/admin/core/types';
import { RANGE_LABELS, STATUS_LABEL, STATUS_TONE, dayLabel, isRangeKey, rangeFor, realName, roleLabel, shortSid, statusKey } from '@/features/admin/core/util';

const RANGE_KEYS: RangeKey[] = ['today', '7d', '30d', '90d'];
/** The design marks a 38% billable rate as low. */
const LOW_BILLABLE = 0.4;
const FIRST_CALLS = 8;

/** One agent: profile, wallet, stats for the range, recent calls and the admin actions. */
export default function AdminAgentDetail() {
  const params = useLocalSearchParams<{ id: string; range?: string }>();
  const id = String(params.id ?? '');
  const [rangeKey, setRangeKey] = useState<RangeKey>(isRangeKey(params.range) ? params.range : '7d');
  const range = useMemo(() => rangeFor(rangeKey), [rangeKey]);

  // There is no single-agent endpoint: the profile row comes from the directory and the calls from the drill-down.
  const directory = useAgentsDirectory(range);
  const overview = useOverview();
  const drill = useDrilldown('agent', id, range);
  const { refreshing, onRefresh } = useManualRefresh(directory.refetch, overview.refetch, drill.refetch);
  const [openLogId, setOpenLogId] = useState<string | null>(null);
  const [allCalls, setAllCalls] = useState(false);

  const row = directory.data?.find((a) => a.agentId === id);
  const live = overview.data?.agents.find((a) => a.id === id);
  const liveCall = overview.data?.liveCalls.find((c) => c.agentId === id);
  const campaignLabel = (cid?: string | null) => overview.data?.campaigns.find((c) => c.id === cid)?.label ?? cid ?? null;

  const name = row?.agentName || realName(live, liveCall) || row?.email || id;
  const flagged = Boolean(row?.flagged ?? live?.flagged);
  const paused = Boolean(row?.paused ?? live?.paused);
  const state = flagged ? { text: 'Flagged', tone: 'red' as const } : paused ? { text: 'Paused', tone: 'yellow' as const } : { text: 'Active', tone: 'green' as const };
  const liveKey = live ? statusKey(live.status) : null;
  const logs = drill.data?.recentLogs ?? [];
  const openLog = openLogId ? logs.find((l) => l.id === openLogId) ?? null : null;
  const trend = drill.data?.trend ?? [];
  const subtitle = [row?.email, live ? campaignLabel(live.campaignId) : roleLabel(row?.role)].filter(Boolean).join(' · ');

  if (directory.isLoading) {
    return (
      <Screen>
        <TopBar title="Agent" />
        <Loading label="Loading agent" />
      </Screen>
    );
  }

  if (directory.isError) {
    return (
      <Screen>
        <TopBar title="Agent" />
        <ErrorState message={errorMessage(directory.error)} onRetry={() => directory.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen gap={14} onRefresh={onRefresh} refreshing={refreshing}>
      <TopBar title="Agent" />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar name={name} size={56} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T size={20} weight="600" numberOfLines={1}>
            {name}
          </T>
          {subtitle ? (
            <T size={14} color={colors.sub} numberOfLines={1}>
              {subtitle}
            </T>
          ) : null}
        </View>
        <Pill text={state.text} tone={state.tone} />
      </View>

      {!row ? <Banner tone="yellow" text="No account was found for this ID. It may be a stale session in the pool; you can still force remove it." /> : null}
      {flagged && (row?.flagReason || live?.flagReason) ? <Banner tone="red" text={`Flag reason: ${row?.flagReason || live?.flagReason}`} /> : null}
      {liveKey ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Pill text={`Online · ${STATUS_LABEL[liveKey]}`} tone={STATUS_TONE[liveKey]} dot />
          <T size={14} color={colors.sub}>
            {campaignLabel(live?.campaignId) ?? 'No campaign'}
          </T>
        </View>
      ) : null}

      {row ? (
        <>
          <ChipRow>
            {RANGE_KEYS.map((key) => (
              <FilterChip key={key} text={RANGE_LABELS[key]} selected={rangeKey === key} onPress={() => setRangeKey(key)} />
            ))}
          </ChipRow>
          <Grid cols={3}>
            <Stat label="Calls" value={row.calls} />
            <Stat label="Answer %" value={pct(row.answerRate)} />
            <Stat label="Billable %" value={pct(row.billableRate)} color={row.calls > 0 && row.billableRate < LOW_BILLABLE ? colors.red : colors.text} />
            <Stat label="Total cost" value={money(row.totalCost, { cents: true })} />
            <Stat label="Balance" value={typeof row.walletBalanceCents === 'number' ? cents(row.walletBalanceCents) : '—'} color={Number(row.walletBalanceCents) < 0 ? colors.red : colors.text} />
            <Stat label="Avg handle" value={clock(row.avgHandleTime)} />
          </Grid>
        </>
      ) : null}

      <AgentActions agentId={id} name={name} role={String(row?.role || 'agent')} flagged={flagged} paused={paused} online={Boolean(live)} />

      {row ? (
        <Card gap={0} pad={16} style={{ paddingVertical: 4 }}>
          <KV k="Email" v={row.email || 'None'} />
          <KV
            k="Phone"
            v={
              row.phone ? (
                <Pressable accessibilityRole="link" accessibilityLabel={`Call ${formatPhone(row.phone)}`} onPress={() => Linking.openURL(`tel:${row.phone}`).catch(() => toast.error('This device cannot place calls.'))} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                  <T size={15} weight="500" color={colors.green}>
                    {formatPhone(row.phone)}
                  </T>
                  <PhoneCall size={16} color={colors.green} />
                </Pressable>
              ) : (
                'No phone on file'
              )
            }
          />
          <KV k="Role" v={roleLabel(row.role)} />
          <KV k="Agency" v={row.agencyId || 'Platform (no agency)'} />
          <KV k="Signed up" v={dateOnly(row.createdAt) || 'Unknown'} />
          <KV
            k="Agent ID"
            last
            v={
              <Pressable accessibilityRole="button" accessibilityLabel="Copy agent ID" onPress={() => copyText(id, 'Agent ID')} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                <T size={15} weight="500">
                  {shortSid(id)}
                </T>
                <Copy size={16} color={colors.sub} />
              </Pressable>
            }
          />
        </Card>
      ) : null}

      <View style={{ gap: 8 }}>
        <Label>Calls · {RANGE_LABELS[rangeKey]}</Label>
        {drill.isLoading ? (
          <Loading label="Loading calls" />
        ) : drill.isError ? (
          <ErrorState message={errorMessage(drill.error)} onRetry={() => drill.refetch()} />
        ) : logs.length === 0 ? (
          <EmptyState title="No calls in this range" body="Try a wider range." />
        ) : (
          <>
            {trend.length > 1 ? (
              <Card gap={10}>
                <T size={14} color={colors.sub}>
                  Calls per day · {drill.data?.outcomes.billable ?? 0} billable, {drill.data?.outcomes.missed ?? 0} missed
                </T>
                <Bars values={trend.map((d) => d.calls)} height={72} labels={trend.length <= 10 ? trend.map((d) => dayLabel(d.day)) : undefined} />
              </Card>
            ) : null}
            <Card gap={0} style={{ paddingVertical: 4 }}>
              {(allCalls ? logs : logs.slice(0, FIRST_CALLS)).map((log, i, arr) => (
                <CallLogRow key={log.id} log={log} last={i === arr.length - 1} onPress={() => setOpenLogId(log.id)} />
              ))}
            </Card>
            {logs.length > FIRST_CALLS && !allCalls ? <Button text={`Show all ${logs.length} calls`} kind="soft" height={48} onPress={() => setAllCalls(true)} /> : null}
            {logs.length >= 50 ? (
              <T size={13} color={colors.sub}>
                Showing the 50 most recent calls in this range.
              </T>
            ) : null}
          </>
        )}
      </View>

      <CallLogSheet log={openLog} onClose={() => setOpenLogId(null)} />
    </Screen>
  );
}
