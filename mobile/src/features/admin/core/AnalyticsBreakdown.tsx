import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Flag } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, Card, Chevron, EmptyState, Segmented, T } from '@/components/ui';
import { clock, money, pct } from '@/lib/format';
import { ChipRow, SearchField, SelectChip } from './parts';
import type { AgentMetrics, AnalyticsMetrics, CampaignMetrics, RangeKey } from './types';

type SortKey = 'calls' | 'totalCost' | 'answerRate' | 'billableRate' | 'avgHandleTime' | 'name';
const SORTS: { value: SortKey; label: string }[] = [
  { value: 'calls', label: 'Calls' },
  { value: 'totalCost', label: 'Spend' },
  { value: 'answerRate', label: 'Answer rate' },
  { value: 'billableRate', label: 'Billable rate' },
  { value: 'avgHandleTime', label: 'Avg handle' },
  { value: 'name', label: 'Name' },
];

const PAGE = 20;

const statsLine = (m: AnalyticsMetrics) => `${m.calls} call${m.calls === 1 ? '' : 's'} · ${pct(m.answerRate)} answered · ${pct(m.billableRate)} billable · ${clock(m.avgHandleTime)} avg`;

function sortRows<T extends AnalyticsMetrics>(rows: T[], key: SortKey, nameOf: (row: T) => string) {
  return [...rows].sort((a, b) => (key === 'name' ? nameOf(a).localeCompare(nameOf(b)) : Number(b[key] ?? 0) - Number(a[key] ?? 0) || nameOf(a).localeCompare(nameOf(b))));
}

type Props = { campaigns: CampaignMetrics[]; agents: AgentMetrics[]; rangeKey: RangeKey };

/** By-campaign and by-agent tables from the analytics bundle. A row opens its calls, trend and outcomes. */
export function AnalyticsBreakdown({ campaigns, agents, rangeKey }: Props) {
  const [tab, setTab] = useState<'campaigns' | 'agents'>('campaigns');
  const [sort, setSort] = useState<SortKey>('calls');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);

  const campaignRows = useMemo(() => sortRows(campaigns, sort, (c) => c.campaignLabel || c.campaign), [campaigns, sort]);
  const agentRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? agents.filter((a) => `${a.agentName ?? ''} ${a.agentId}`.toLowerCase().includes(q)) : agents;
    return sortRows(list, sort, (a) => a.agentName || a.agentId);
  }, [agents, sort, query]);

  return (
    <View style={{ gap: 10 }}>
      <T size={16} weight="600" accessibilityRole="header">
        Performance breakdown
      </T>
      <Segmented
        options={[
          { value: 'campaigns', label: `Campaigns ${campaigns.length}` },
          { value: 'agents', label: `Agents ${agents.length}` },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'agents' ? <SearchField value={query} onChange={setQuery} placeholder="Search agent name or ID" /> : null}
      <ChipRow>
        <SelectChip title="Sort by" prefix="Sort" options={SORTS} value={sort} onChange={setSort} />
      </ChipRow>

      {tab === 'campaigns' ? (
        campaignRows.length === 0 ? (
          <EmptyState title="No campaign activity in this range" />
        ) : (
          <Card gap={0} style={{ paddingVertical: 4 }}>
            {campaignRows.map((c, i) => (
              <BreakdownRow
                key={c.campaign}
                title={c.campaignLabel || c.campaign}
                meta={statsLine(c)}
                spend={c.totalCost}
                last={i === campaignRows.length - 1}
                onPress={() => router.push({ pathname: '/admin/analytics', params: { campaign: c.campaign, label: c.campaignLabel || c.campaign, range: rangeKey } })}
              />
            ))}
          </Card>
        )
      ) : agentRows.length === 0 ? (
        <EmptyState title={query ? 'No agents match that search' : 'No agent activity in this range'} />
      ) : (
        <>
          <Card gap={0} style={{ paddingVertical: 4 }}>
            {agentRows.slice(0, shown).map((a, i, arr) => (
              <BreakdownRow
                key={a.agentId}
                title={a.agentName || a.agentId}
                flagged={a.flagged}
                meta={statsLine(a)}
                spend={a.totalCost}
                last={i === arr.length - 1}
                onPress={() => router.push({ pathname: '/admin/agents/[id]', params: { id: a.agentId, range: rangeKey } })}
              />
            ))}
          </Card>
          {agentRows.length > shown ? <Button text={`Show more (${shown} of ${agentRows.length})`} kind="soft" height={48} onPress={() => setShown((n) => n + PAGE)} /> : null}
        </>
      )}
    </View>
  );
}

function BreakdownRow({ title, meta, spend, flagged, last, onPress }: { title: string; meta: string; spend: number; flagged?: boolean; last: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}${flagged ? ', flagged' : ''}, ${meta}, spend ${money(spend)}`}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 68, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.lineSoft, opacity: pressed ? 0.7 : 1 })}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T size={16} weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>
            {title}
          </T>
          {flagged ? <Flag size={14} color={colors.red} /> : null}
        </View>
        <T size={13} color={colors.sub} tabular lh={1.3}>
          {meta}
        </T>
      </View>
      <T size={16} weight="600" tabular>
        {money(spend)}
      </T>
      <Chevron />
    </Pressable>
  );
}
