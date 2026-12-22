import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { Flag, Search, Users } from 'lucide-react-native';
import { colors, tones } from '@/theme';
import { Avatar, Card, EmptyState, ErrorState, Grid, Label, Loading, Pill, Screen, Stat, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { timer } from '@/lib/format';
import { getSocket } from '@/services/socket';
import { useOverview } from '@/features/admin/core/api';
import { useManualRefresh, useNow } from '@/features/admin/core/hooks';
import { LiveAgentSheet, timerColor } from '@/features/admin/core/LiveAgentSheet';
import { BarRow, ChipRow, FilterChip, PageTitle, SearchField, SelectChip } from '@/features/admin/core/parts';
import type { LiveAgent, LiveCall } from '@/features/admin/core/types';
import { STATUS_LABEL, STATUS_ORDER, STATUS_TONE, liveSeconds, realName, statusKey, type StatusKey } from '@/features/admin/core/util';

/** The website polls every 15 s while its tab is visible. */
const POLL_MS = 15_000;

/** Who is online right now, what they are doing, and how long each call has run. */
export default function AdminLive() {
  const focused = useIsFocused();
  const overview = useOverview(focused ? POLL_MS : false);
  const now = useNow(focused);
  const { refreshing, onRefresh } = useManualRefresh(overview.refetch);
  const [status, setStatus] = useState<'all' | StatusKey>('all');
  const [campaign, setCampaign] = useState('all');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  // The server broadcasts the pool size to every client whenever it changes; use it to refresh early.
  const { refetch, dataUpdatedAt } = overview;
  useEffect(() => {
    if (!focused) return undefined;
    const socket = getSocket();
    let last = 0;
    const onPoolChange = () => {
      if (Date.now() - last < 3000) return;
      last = Date.now();
      void refetch();
    };
    socket.on('stats:agent_count', onPoolChange);
    return () => {
      socket.off('stats:agent_count', onPoolChange);
    };
  }, [focused, refetch]);

  const data = overview.data;
  const sync = useMemo(() => {
    const serverAt = Date.parse(data?.live?.generatedAt ?? '');
    const receivedAt = data?.receivedAt ?? 0;
    return { offsetMs: Number.isFinite(serverAt) && receivedAt ? serverAt - receivedAt : 0, receivedAt };
  }, [data]);

  const callsByAgent = useMemo(() => new Map((data?.liveCalls ?? []).map((c): [string, LiveCall] => [c.agentId, c])), [data]);

  // Online agents, plus a row for any live call whose agent is missing from the pool list.
  const agents = useMemo(() => {
    const list: LiveAgent[] = [...(data?.agents ?? [])];
    const known = new Set(list.map((a) => a.id));
    (data?.liveCalls ?? []).forEach((c) => {
      if (c.agentId && !known.has(c.agentId)) list.push({ id: c.agentId, displayName: c.agentName, campaignId: c.campaignId, status: c.status ?? 'IN_CALL', phone: c.phone });
    });
    return list;
  }, [data]);

  const campaignName = useMemo(() => {
    const labels = new Map((data?.campaigns ?? []).map((c): [string, string] => [c.id, c.label || c.id]));
    return (id?: string | null) => (id ? labels.get(id) ?? id : 'No campaign');
  }, [data]);

  const counts = useMemo(() => {
    const c: Record<StatusKey, number> = { incall: 0, ringing: 0, wrapup: 0, available: 0, paused: 0, unknown: 0 };
    agents.forEach((a) => (c[statusKey(a.status)] += 1));
    return c;
  }, [agents]);

  const campaignRows = useMemo(
    () =>
      Object.entries(data?.byCampaign ?? {})
        .map(([id, n]) => ({ id, n: Number(n) || 0 }))
        .sort((a, b) => b.n - a.n || a.id.localeCompare(b.id)),
    [data],
  );
  const campaignMax = Math.max(1, ...campaignRows.map((r) => r.n));
  const campaignOptions = useMemo(() => [{ value: 'all', label: 'All campaigns' }, ...campaignRows.map((r) => ({ value: r.id, label: campaignName(r.id) }))], [campaignRows, campaignName]);

  // A filter whose bucket emptied out would hide everyone; fall back to "all".
  const statusValid = status === 'all' || counts[status] > 0 || status === 'incall' || status === 'available';
  const campaignValid = campaign === 'all' || campaignRows.some((r) => r.id === campaign);
  const activeStatus = statusValid ? status : 'all';
  const activeCampaign = campaignValid ? campaign : 'all';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return agents
      .filter((a) => activeStatus === 'all' || statusKey(a.status) === activeStatus)
      .filter((a) => activeCampaign === 'all' || a.campaignId === activeCampaign)
      .filter((a) => !q || [realName(a), a.id, a.phone, a.campaignId, campaignName(a.campaignId), ...(a.licensedStates ?? [])].filter(Boolean).join(' ').toLowerCase().includes(q))
      .sort(
        (a, b) =>
          STATUS_ORDER.indexOf(statusKey(a.status)) - STATUS_ORDER.indexOf(statusKey(b.status)) || (realName(a) ?? `~${a.id}`).localeCompare(realName(b) ?? `~${b.id}`),
      );
  }, [agents, activeStatus, activeCampaign, query, campaignName]);

  const activeSecs = (data?.liveCalls ?? []).filter((c) => c.status !== 'WRAP_UP').map((c) => liveSeconds(c, now, sync));
  const longest = activeSecs.length ? Math.max(...activeSecs) : 0;
  const refreshIn = dataUpdatedAt ? Math.max(0, Math.ceil((dataUpdatedAt + POLL_MS - now) / 1000)) : null;
  const filtersOn = activeStatus !== 'all' || activeCampaign !== 'all' || query.trim() !== '';
  const openAgent = openId ? agents.find((a) => a.id === openId) ?? null : null;
  const openCall = openAgent ? callsByAgent.get(openAgent.id) ?? null : null;

  const refreshPill = (
    <Pressable accessibilityRole="button" accessibilityLabel="Refresh now" onPress={() => overview.refetch()} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Pill text={overview.isFetching ? 'Updating…' : refreshIn != null ? `Refresh in ${refreshIn}s` : 'Live'} tone={overview.isError ? 'red' : 'green'} dot />
    </Pressable>
  );

  return (
    <Screen bottomInset={false} gap={14} onRefresh={onRefresh} refreshing={refreshing}>
      <PageTitle title="Live operations" right={refreshPill} />

      {overview.isLoading ? (
        <Loading label="Loading the live pool" />
      ) : !data ? (
        <ErrorState message={errorMessage(overview.error)} onRetry={() => overview.refetch()} />
      ) : (
        <>
          {overview.isError ? (
            <T size={13} color={colors.red}>
              Could not refresh. Showing the last numbers received.
            </T>
          ) : null}

          <Grid cols={3}>
            <Stat big label="Live agents" value={data.totalAgents ?? agents.length} />
            <Stat big label="Busy" value={data.pool?.busy?.length ?? 0} />
            <Stat big label="Longest call" value={activeSecs.length ? timer(longest) : '—'} color={activeSecs.length ? timerColor(longest) : colors.text} />
          </Grid>

          {campaignRows.length > 0 ? (
            <Card gap={6}>
              <Label>Agents by campaign</Label>
              {campaignRows.map((r) => (
                <BarRow
                  key={r.id}
                  label={campaignName(r.id)}
                  value={String(r.n)}
                  pct={(r.n / campaignMax) * 100}
                  color={activeCampaign === r.id ? colors.green : '#6a6a6a'}
                  onPress={() => setCampaign(activeCampaign === r.id ? 'all' : r.id)}
                />
              ))}
            </Card>
          ) : null}

          <SearchField value={query} onChange={setQuery} placeholder="Search name, ID, phone or state" />

          <ChipRow>
            <FilterChip text={`All ${agents.length}`} selected={activeStatus === 'all'} onPress={() => setStatus('all')} />
            {STATUS_ORDER.filter((k) => counts[k] > 0 || k === 'incall' || k === 'available').map((k) => (
              <FilterChip key={k} text={`${STATUS_LABEL[k]} ${counts[k]}`} selected={activeStatus === k} onPress={() => setStatus(k)} />
            ))}
            {campaignOptions.length > 2 ? <SelectChip title="Campaign" options={campaignOptions} value={activeCampaign} onChange={setCampaign} highlight={activeCampaign !== 'all'} /> : null}
          </ChipRow>

          {agents.length === 0 ? (
            <EmptyState icon={Users} title="No agents online" body="Agents appear here as soon as they go live." />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No agents match these filters"
              action={
                filtersOn ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      setStatus('all');
                      setCampaign('all');
                      setQuery('');
                    }}
                    style={{ minHeight: 44, justifyContent: 'center' }}
                  >
                    <T size={15} weight="600" color={colors.green}>
                      Clear filters
                    </T>
                  </Pressable>
                ) : undefined
              }
            />
          ) : (
            <View>
              {filtered.map((agent, i) => {
                const call = callsByAgent.get(agent.id);
                return <AgentRow key={agent.id} agent={agent} call={call} seconds={call ? liveSeconds(call, now, sync) : null} campaign={campaignName(agent.campaignId)} last={i === filtered.length - 1} onPress={() => setOpenId(agent.id)} />;
              })}
            </View>
          )}
        </>
      )}

      <LiveAgentSheet agent={openAgent} call={openCall} seconds={openCall ? liveSeconds(openCall, now, sync) : null} campaignName={campaignName} onClose={() => setOpenId(null)} />
    </Screen>
  );
}

type RowProps = { agent: LiveAgent; call?: LiveCall; seconds: number | null; campaign: string; last: boolean; onPress: () => void };

function AgentRow({ agent, call, seconds, campaign, last, onPress }: RowProps) {
  const key = statusKey(agent.status);
  const name = realName(agent, call);
  const states = agent.licensedStates?.length ?? 0;
  const detail = call && seconds != null ? timer(seconds) : `${states} state${states === 1 ? '' : 's'}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name ?? 'Unnamed agent'}, ${STATUS_LABEL[key]}, ${campaign}, ${detail}${agent.flagged ? ', flagged' : ''}`}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.lineSoft, opacity: pressed ? 0.7 : 1 })}
    >
      <Avatar name={name ?? '?'} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T size={16} weight="600" numberOfLines={1} color={name ? colors.text : colors.sub} style={{ flexShrink: 1 }}>
            {name ?? 'Unnamed agent'}
          </T>
          {agent.flagged ? <Flag size={14} color={tones.red.fg} /> : null}
        </View>
        <T size={14} color={colors.sub} numberOfLines={1} tabular>
          {campaign} ·{' '}
          <T size={14} tabular color={call && seconds != null ? (timerColor(seconds, call.status) === colors.text ? colors.sub : timerColor(seconds, call.status)) : colors.sub}>
            {detail}
          </T>
        </T>
      </View>
      <Pill text={STATUS_LABEL[key]} tone={STATUS_TONE[key]} />
    </Pressable>
  );
}
