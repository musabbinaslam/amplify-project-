import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { deviceTimeZone } from '@/lib/format';

export type Period = 'today' | 'week' | 'month' | 'all';

export const PERIODS: { value: Period; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This Week' },
  { value: 'month', label: 'This Month' },
  { value: 'all', label: 'All-Time' },
];

export type LeaderboardEntry = {
  agentId: string;
  name: string | null;
  photoURL?: string | null;
  calls: number;
  billableCalls: number;
  policiesClosed: number;
  /** Percent, 0–100. */
  policyClosedRate: number;
  revenue: number;
  /** Seconds. */
  avgDuration: number;
  totalDuration: number;
  /** Null for the signed-in agent when they are not on the board yet. */
  rank: number | null;
};

export type Leaderboard = {
  period: Period;
  window: { from: string; to: string } | null;
  totalAgents: number;
  entries: LeaderboardEntry[];
  /** The signed-in agent; null for staff and agency members, who are not ranked. */
  me: LeaderboardEntry | null;
  generatedAt: string | null;
};

/** Platform agents ranked by policies closed, then revenue, then calls (the server's order). */
export const useLeaderboard = (period: Period) =>
  useQuery({
    queryKey: ['leaderboard', period],
    queryFn: async (): Promise<Leaderboard> => {
      const data = await api<Partial<Leaderboard>>('/api/leaderboard', { query: { period, tz: deviceTimeZone() } });
      return {
        period: data?.period ?? period,
        window: data?.window ?? null,
        totalAgents: data?.totalAgents ?? 0,
        entries: Array.isArray(data?.entries) ? data.entries : [],
        me: data?.me ?? null,
        generatedAt: data?.generatedAt ?? null,
      };
    },
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

/** The line under "Ranked #N", same wording as the website. */
export function standing(board: Leaderboard): { title: string; sub: string } | null {
  const { me, entries, totalAgents } = board;
  if (!me) return null;
  if (!me.rank) return { title: 'Get on the board', sub: 'Close your first policy to claim a spot.' };
  if (me.rank === 1) return { title: "You're the champion", sub: 'Top of the leaderboard. Keep the crown!' };
  if (me.rank <= 3) return { title: "You're on the podium!", sub: `Ranked #${me.rank} of ${totalAgents}.` };
  const title = `Ranked #${me.rank} of ${totalAgents}`;
  const nextUp = entries.find((e) => e.rank === me.rank! - 1);
  if (!nextUp) return { title, sub: 'Keep climbing!' };
  const gap = Math.max(0, nextUp.policiesClosed - me.policiesClosed);
  return { title, sub: gap === 0 ? `Neck and neck with #${nextUp.rank}. Close one more policy to break ahead.` : `${gap} ${gap === 1 ? 'policy' : 'policies'} to overtake #${nextUp.rank}` };
}
