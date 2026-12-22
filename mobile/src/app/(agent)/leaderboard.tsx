import { useState } from 'react';
import { View } from 'react-native';
import { RefreshCw, Trophy } from 'lucide-react-native';
import { colors } from '@/theme';
import { Avatar, Button, EmptyState, ErrorState, Loading, Screen, Segmented, T, TopBar } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { clock } from '@/lib/format';
import { useAuth } from '@/store/auth';
import { IconButton } from '@/features/profile/kit';
import { PERIODS, standing, useLeaderboard, type LeaderboardEntry, type Period } from '@/features/leaderboard/api';

const PAGE = 25;
const PODIUM = {
  1: { label: 'Champion', height: 96, bg: '#132613', fg: colors.green },
  2: { label: 'Runner-up', height: 72, bg: colors.card2, fg: colors.text },
  3: { label: 'Third place', height: 58, bg: colors.card2, fg: colors.text },
} as const;

const nameOf = (entry: LeaderboardEntry) => entry.name || 'Agent';

function PodiumColumn({ entry, mine }: { entry: LeaderboardEntry; mine: boolean }) {
  const place = PODIUM[(entry.rank ?? 3) as 1 | 2 | 3] ?? PODIUM[3];
  const first = entry.rank === 1;
  return (
    <View accessible accessibilityLabel={`${place.label}: ${nameOf(entry)}${mine ? ' (you)' : ''}, ${entry.policiesClosed} policies closed`} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
      <Avatar name={nameOf(entry)} size={first ? 48 : 42} bg={first ? colors.green : colors.avatar} fg={first ? colors.onGreen : colors.text} />
      <T size={15} weight="600" numberOfLines={1} center style={{ alignSelf: 'stretch' }}>
        {nameOf(entry)}
        {mine ? ' (you)' : ''}
      </T>
      <View style={{ alignSelf: 'stretch', height: place.height, backgroundColor: place.bg, borderTopLeftRadius: 14, borderTopRightRadius: 14, alignItems: 'center', justifyContent: 'center' }}>
        <T size={24} weight="700" color={place.fg} tabular>
          {entry.policiesClosed}
        </T>
        <T size={12} color="#c9c7c7">
          {place.label}
        </T>
      </View>
    </View>
  );
}

function MeStat({ value, label }: { value: string | number; label: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, gap: 2 }}>
      <T size={15} weight="600" tabular>
        {value}
      </T>
      <T size={12} color={colors.label}>
        {label}
      </T>
    </View>
  );
}

function RankRow({ entry, leader, mine }: { entry: LeaderboardEntry; leader: number; mine: boolean }) {
  const pct = leader > 0 ? Math.max(3, Math.min(100, Math.round((entry.policiesClosed / leader) * 100))) : 0;
  return (
    <View
      accessible
      accessibilityLabel={`Rank ${entry.rank}, ${nameOf(entry)}${mine ? ' (you)' : ''}, ${entry.policiesClosed} policies closed`}
      style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 12, ...(mine ? { backgroundColor: '#111a11', borderRadius: 14, marginHorizontal: -10, paddingHorizontal: 10 } : null) }}
    >
      <T size={15} weight="600" color={mine ? colors.green : colors.sub} tabular style={{ minWidth: 30 }}>
        #{entry.rank}
      </T>
      <Avatar name={nameOf(entry)} size={34} bg={mine ? colors.green : colors.avatar} fg={mine ? colors.onGreen : colors.text} />
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <T size={15} weight="600" numberOfLines={1}>
          {nameOf(entry)}
          {mine ? ' (you)' : ''}
        </T>
        <View style={{ height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.1)' }}>
          <View style={{ width: `${pct}%`, height: 5, borderRadius: 3, backgroundColor: colors.green }} />
        </View>
      </View>
      <T size={16} weight="600" tabular style={{ minWidth: 28, textAlign: 'right' }}>
        {entry.policiesClosed}
      </T>
    </View>
  );
}

/** Platform leaderboard: podium for the top three, the agent's own standing, then everyone else. */
export default function LeaderboardScreen() {
  const uid = useAuth((s) => s.user?.uid);
  const [period, setPeriod] = useState<Period>('month'); // the website opens on This Month
  const [limit, setLimit] = useState(PAGE);
  const board = useLeaderboard(period);
  const data = board.data;

  const pick = (next: Period) => {
    setPeriod(next);
    setLimit(PAGE);
  };

  const meId = data?.me?.agentId ?? uid;
  const entries = data?.entries ?? [];
  const top = entries.slice(0, 3);
  // Stage order: second, first, third.
  const stage = top.length === 3 ? [top[1], top[0], top[2]] : top;
  const rest = entries.filter((e) => (e.rank ?? 0) > 3);
  const leader = entries[0]?.policiesClosed ?? 0;
  const mine = data ? standing(data) : null;
  const updated = data?.generatedAt ? new Date(data.generatedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : null;
  const switching = board.isPlaceholderData;

  return (
    <Screen gap={12} onRefresh={() => board.refetch()} refreshing={board.isRefetching && !switching}>
      <TopBar title="Leaderboard" right={<IconButton icon={RefreshCw} label="Refresh" disabled={board.isFetching} onPress={() => board.refetch()} />} />
      <Segmented options={PERIODS} value={period} onChange={pick} />
      <T size={14} color={colors.sub}>
        Top agents by policies closed{updated && !switching ? ` · Updated ${updated}` : ''}
      </T>

      {board.isLoading ? (
        <Loading label="Loading leaderboard" />
      ) : board.isError && !data ? (
        <ErrorState message={errorMessage(board.error)} onRetry={() => board.refetch()} />
      ) : !data || entries.length === 0 ? (
        <EmptyState icon={Trophy} title="The stage is set" body="No policies closed this period yet. Be the first to claim the crown." />
      ) : (
        <View style={{ gap: 12, opacity: switching ? 0.5 : 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 4 }}>
            {stage.map((entry) => (
              <PodiumColumn key={entry.agentId} entry={entry} mine={entry.agentId === meId} />
            ))}
          </View>

          {data.me && mine ? (
            <View style={{ backgroundColor: '#111a11', borderRadius: 18, paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar name={nameOf(data.me)} bg={colors.green} fg={colors.onGreen} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T size={17} weight="600">
                    {mine.title}
                  </T>
                  <T size={14} color="#c9c7c7" lh={1.35}>
                    {mine.sub}
                  </T>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <MeStat value={data.me.policiesClosed} label="Policies" />
                <MeStat value={`${data.me.policyClosedRate}%`} label="Rate" />
                <MeStat value={clock(data.me.avgDuration)} label="Avg" />
              </View>
            </View>
          ) : null}

          {rest.length > 0 ? (
            <View>
              {rest.slice(0, limit).map((entry) => (
                <RankRow key={entry.agentId} entry={entry} leader={leader} mine={entry.agentId === meId} />
              ))}
            </View>
          ) : null}
          {rest.length > limit ? <Button text={`Show more (${rest.length - limit} left)`} kind="soft" height={48} onPress={() => setLimit((n) => n + PAGE)} /> : null}
        </View>
      )}

      {board.isError && data ? (
        <T size={13} color={colors.red}>
          Could not refresh. Showing the last results.
        </T>
      ) : null}
    </Screen>
  );
}
