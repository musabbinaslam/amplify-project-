import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Flag, Pause, Search } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, Button, EmptyState, ErrorState, Loading, Money, Screen, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { cents, pct } from '@/lib/format';
import { useAgentsDirectory, useOverview } from '@/features/admin/core/api';
import { useManualRefresh } from '@/features/admin/core/hooks';
import { ChipRow, FilterChip, PageTitle, SearchField, SelectChip } from '@/features/admin/core/parts';
import type { DirectoryAgent, RangeKey } from '@/features/admin/core/types';
import { rangeFor, roleLabel } from '@/features/admin/core/util';

const PAGE_SIZE = 25;

const RANGES = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
] as const;

type SortKey = 'calls' | 'totalCost' | 'walletBalanceCents' | 'answerRate' | 'billableRate' | 'avgHandleTime' | 'agentName' | 'createdAt';
const SORTS: { value: SortKey; label: string }[] = [
  { value: 'calls', label: 'Calls' },
  { value: 'totalCost', label: 'Total cost' },
  { value: 'walletBalanceCents', label: 'Balance' },
  { value: 'answerRate', label: 'Answer %' },
  { value: 'billableRate', label: 'Billable %' },
  { value: 'avgHandleTime', label: 'Avg handle' },
  { value: 'agentName', label: 'Name' },
  { value: 'createdAt', label: 'Signed up' },
];

const AGENCY = [
  { value: 'all', label: 'All agents' },
  { value: 'platform', label: 'Platform only' },
  { value: 'agency', label: 'In an agency' },
] as const;

const ACTIVITY = [
  { value: 'all', label: 'Any activity' },
  { value: 'with_calls', label: 'With calls in range' },
  { value: 'no_calls', label: 'No calls in range' },
] as const;

type StatusFilter = 'all' | 'flagged' | 'active';

const nameOf = (row: DirectoryAgent) => row.agentName || row.email || row.agentId;

function compare(a: DirectoryAgent, b: DirectoryAgent, key: SortKey, dir: 1 | -1) {
  if (key === 'agentName') return dir * nameOf(a).localeCompare(nameOf(b));
  if (key === 'createdAt') return dir * ((a.createdAt ? Date.parse(a.createdAt) : 0) - (b.createdAt ? Date.parse(b.createdAt) : 0));
  const diff = Number(a[key] ?? 0) - Number(b[key] ?? 0);
  return diff !== 0 ? dir * diff : nameOf(a).localeCompare(nameOf(b));
}

/** Every account with its stats for the range. The API sends the whole directory, so search, filters and paging run here. */
export default function AdminAgents() {
  const [rangeKey, setRangeKey] = useState<RangeKey>('7d');
  const range = useMemo(() => rangeFor(rangeKey), [rangeKey]);
  const directory = useAgentsDirectory(range);
  const overview = useOverview();
  const { refreshing, onRefresh } = useManualRefresh(directory.refetch, overview.refetch);

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [role, setRole] = useState('all');
  const [agency, setAgency] = useState<(typeof AGENCY)[number]['value']>('all');
  const [activity, setActivity] = useState<(typeof ACTIVITY)[number]['value']>('all');
  const [sortKey, setSortKey] = useState<SortKey>('calls');
  const [dir, setDir] = useState<1 | -1>(-1);
  const [paging, setPaging] = useState({ key: '', shown: PAGE_SIZE });

  const agents = useMemo(() => directory.data ?? [], [directory.data]);
  const online = useMemo(() => new Set((overview.data?.agents ?? []).map((a) => a.id)), [overview.data]);

  const roleOptions = useMemo(() => {
    const roles = [...new Set(agents.map((a) => String(a.role || 'agent').toLowerCase()))].sort();
    return [{ value: 'all', label: 'All roles' }, ...roles.map((r) => ({ value: r, label: roleLabel(r) }))];
  }, [agents]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return agents
      .filter((row) => {
        if (status === 'flagged' && !row.flagged) return false;
        if (status === 'active' && row.flagged) return false;
        if (onlineOnly && !online.has(row.agentId)) return false;
        if (role !== 'all' && String(row.role || 'agent').toLowerCase() !== role) return false;
        if (agency === 'platform' && row.agencyId) return false;
        if (agency === 'agency' && !row.agencyId) return false;
        if (activity === 'with_calls' && row.calls <= 0) return false;
        if (activity === 'no_calls' && row.calls > 0) return false;
        if (!q) return true;
        return [row.agentName, row.agentId, row.email, row.phone, row.role, row.agencyId].filter(Boolean).join(' ').toLowerCase().includes(q);
      })
      .sort((a, b) => compare(a, b, sortKey, dir));
  }, [agents, query, status, onlineOnly, online, role, agency, activity, sortKey, dir]);

  // Any change to what is listed starts again from the first page.
  const listKey = [query, status, onlineOnly, role, agency, activity, sortKey, dir, rangeKey].join('|');
  const shown = paging.key === listKey ? paging.shown : PAGE_SIZE;

  const page = list.slice(0, shown);
  const filtersOn = query.trim() !== '' || status !== 'all' || onlineOnly || role !== 'all' || agency !== 'all' || activity !== 'all';
  const clear = () => {
    setQuery('');
    setStatus('all');
    setOnlineOnly(false);
    setRole('all');
    setAgency('all');
    setActivity('all');
  };

  return (
    <Screen bottomInset={false} gap={12} onRefresh={onRefresh} refreshing={refreshing}>
      <PageTitle title="Agents" />
      <SearchField value={query} onChange={setQuery} placeholder="Search name, email, phone or ID" />

      <ChipRow>
        <FilterChip text="All" selected={status === 'all'} onPress={() => setStatus('all')} />
        <FilterChip text="Flagged only" selected={status === 'flagged'} onPress={() => setStatus('flagged')} />
        <FilterChip text="Not flagged" selected={status === 'active'} onPress={() => setStatus('active')} />
        <FilterChip text={`Online now${overview.data ? ` ${online.size}` : ''}`} selected={onlineOnly} onPress={() => setOnlineOnly((v) => !v)} />
      </ChipRow>
      <ChipRow>
        <SelectChip
          title="Sort by"
          prefix="Sort"
          options={SORTS}
          value={sortKey}
          onChange={(next) => {
            setSortKey(next);
            setDir(next === 'agentName' ? 1 : -1);
          }}
        />
        <FilterChip
          text={dir === -1 ? 'High to low' : 'Low to high'}
          onPress={() => setDir((d) => (d === -1 ? 1 : -1))}
          trailing={dir === -1 ? <ArrowDownWideNarrow size={16} color={colors.sub} /> : <ArrowUpNarrowWide size={16} color={colors.sub} />}
        />
        <SelectChip title="Stats for" options={RANGES} value={rangeKey} onChange={setRangeKey} />
        <SelectChip title="Role" options={roleOptions} value={role} onChange={setRole} highlight={role !== 'all'} />
        <SelectChip title="Agency" options={AGENCY} value={agency} onChange={setAgency} highlight={agency !== 'all'} />
        <SelectChip title="Activity" options={ACTIVITY} value={activity} onChange={setActivity} highlight={activity !== 'all'} />
      </ChipRow>

      {directory.isLoading ? (
        <Loading label="Loading agents" />
      ) : directory.isError ? (
        <ErrorState message={errorMessage(directory.error)} onRetry={() => directory.refetch()} />
      ) : agents.length === 0 ? (
        <EmptyState title="No accounts yet" body="Agents appear here once they sign up." />
      ) : list.length === 0 ? (
        <EmptyState icon={Search} title="No agents match these filters" action={filtersOn ? <Button text="Clear filters" kind="soft" height={48} onPress={clear} /> : undefined} />
      ) : (
        <>
          <T size={13} color={colors.sub}>
            {list.length === agents.length ? `${agents.length} account${agents.length === 1 ? '' : 's'}` : `${list.length} of ${agents.length} accounts`}
            {directory.isFetching ? ' · updating…' : ''}
          </T>
          <View>
            {page.map((row, i) => (
              <AgentRow key={row.agentId} row={row} online={online.has(row.agentId)} last={i === page.length - 1} onPress={() => router.push({ pathname: '/admin/agents/[id]', params: { id: row.agentId, range: rangeKey } })} />
            ))}
          </View>
          {list.length > shown ? (
            <Button text={`Show ${Math.min(PAGE_SIZE, list.length - shown)} more (${shown} of ${list.length})`} kind="soft" height={48} onPress={() => setPaging({ key: listKey, shown: shown + PAGE_SIZE })} />
          ) : list.length > PAGE_SIZE ? (
            <T size={13} color={colors.sub} center>
              All {list.length} shown
            </T>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function AgentRow({ row, online, last, onPress }: { row: DirectoryAgent; online: boolean; last: boolean; onPress: () => void }) {
  const name = nameOf(row);
  const role = String(row.role || 'agent');
  const stats = row.calls > 0 ? `${row.calls} call${row.calls === 1 ? '' : 's'} · ${pct(row.billableRate)} billable` : 'No calls in range';
  const meta = [stats, role !== 'agent' ? roleLabel(role) : null, online ? 'Online' : null].filter(Boolean).join(' · ');
  const balance = typeof row.walletBalanceCents === 'number' ? cents(row.walletBalanceCents) : '—';
  const state = [row.flagged ? 'flagged' : null, row.paused ? 'paused' : null].filter(Boolean).join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${meta}, balance ${balance}${state ? `, ${state}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.lineSoft, opacity: pressed ? 0.7 : 1 })}
    >
      <View>
        <Avatar name={name} />
        {online ? <View style={{ position: 'absolute', right: 0, bottom: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.green, borderWidth: 2, borderColor: colors.bg }} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T size={16} weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </T>
          {row.flagged ? <Flag size={14} color={colors.red} /> : null}
          {row.paused ? <Pause size={14} color={colors.yellow} /> : null}
        </View>
        <T size={14} color={colors.sub} numberOfLines={1} tabular>
          {meta}
        </T>
      </View>
      <Money text={balance} color={row.flagged || Number(row.walletBalanceCents) < 0 ? colors.red : colors.text} />
    </Pressable>
  );
}
