import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import { colors } from '@/theme';

export type Range = '7d' | '30d' | '90d';
export const RANGES: { value: Range; label: string }[] = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
];

export type Summary = { avgScore: number | null; reviewedCalls: number; improvementPct: number | null; pendingDrills: number };
export type TrendPoint = { day: string; score: number };
export type Outcome = 'sale' | 'no-sale' | 'hangup' | 'callback';
export type Scorecard = {
  id: string;
  callId: string;
  date: string;
  campaign: string;
  state: string | null;
  caller?: string | null;
  outcome: Outcome | string;
  durationSec: number;
  score: number;
  /** 0–1. */
  confidence: number;
  rubric: { key: string; label: string; score: number }[];
  strengths: string[];
  improvements: string[];
  flags?: string[];
};
export type DrillStatus = 'new' | 'in-progress' | 'completed' | 'snoozed';
export type Drill = { id: string; title: string; focus: string; reason: string; recommendedScript: string; status: DrillStatus };

export type Training = { summary: Summary; trend: TrendPoint[]; scorecards: Scorecard[]; drills: Drill[] };

const BASE = '/api/users/me/ai-training';

/** UTC dates, the way the website asks for them. */
function window(range: Range) {
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const to = new Date();
  const from = new Date(to.getTime() - (days - 1) * 86_400_000);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

/** Everything the coaching screen shows for one date range. */
export const useTraining = (range: Range) =>
  useQuery({
    queryKey: ['ai-training', range],
    queryFn: async (): Promise<Training> => {
      const query = window(range);
      const [summary, trend, scorecards, drills] = await Promise.all([
        api<{ summary: Summary }>(`${BASE}/summary`, { query }),
        api<{ points: TrendPoint[] }>(`${BASE}/trend`, { query }),
        api<{ rows: Scorecard[] }>(`${BASE}/scorecards`, { query: { ...query, limit: 150 } }),
        api<{ rows: Drill[] }>(`${BASE}/drills`, { query }),
      ]);
      return {
        summary: summary?.summary ?? { avgScore: null, reviewedCalls: 0, improvementPct: null, pendingDrills: 0 },
        trend: trend?.points ?? [],
        scorecards: scorecards?.rows ?? [],
        drills: drills?.rows ?? [],
      };
    },
  });

export async function setDrillStatus(drillId: string, status: DrillStatus) {
  await api(`${BASE}/drills/${encodeURIComponent(drillId)}/status`, { method: 'POST', body: { status } });
  await queryClient.invalidateQueries({ queryKey: ['ai-training'] });
}

export const OUTCOME_LABEL: Record<string, string> = { sale: 'Sale', 'no-sale': 'No sale', hangup: 'Hang-up', callback: 'Callback' };
export const DRILL_LABEL: Record<DrillStatus, string> = { new: 'New', 'in-progress': 'In progress', completed: 'Completed', snoozed: 'Snoozed' };

export const scoreColor = (score: number) => (score >= 80 ? colors.green : score >= 60 ? colors.yellow : colors.red);
