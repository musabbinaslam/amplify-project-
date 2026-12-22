import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { deviceTimeZone } from '@/lib/format';
import type { AppNotification, Campaign, Wallet } from '@/lib/types';

/** Wallet balance (cents) and the latest 50 transactions. */
export const useWallet = () => useQuery({ queryKey: ['wallet'], queryFn: () => api<Wallet>('/api/stripe/wallet'), staleTime: 15_000 });

/** Campaigns this agent may take calls from (agency members only see their agency's). */
export const useCampaigns = () =>
  useQuery({ queryKey: ['campaigns'], queryFn: async () => (await api<{ campaigns: Campaign[] }>('/api/users/me/campaigns')).campaigns ?? [], staleTime: 60_000 });

/** Bell notifications (general scope, newest first). */
export const useNotifications = () =>
  useQuery({
    queryKey: ['notifications'],
    queryFn: async () => (await api<{ rows: AppNotification[] }>('/api/users/me/notifications', { query: { limit: 30, scope: 'general' } })).rows ?? [],
    refetchInterval: 120_000,
  });

export type DashboardMetrics = {
  todayCalls: number;
  totalCalls: number;
  answeredCalls: number;
  /** Count of billable calls. */
  sales: number;
  answerRate: number;
  bufferHitRate: number;
  /** Dollars. */
  spend: number;
  totalTalkTimeSecs: number;
};

export type DashboardSummary = {
  metrics: DashboardMetrics;
  prevMetrics: DashboardMetrics;
  byDay: Record<string, { calls: number; sales: number }>;
  dispositions: Record<string, number>;
  recentCalls: { id: string; callSid?: string; from?: string; campaign?: string; campaignLabel?: string; type?: string; duration?: number; createdAt?: string; disposition?: string | null; isBillable?: boolean; status?: string }[];
};

/** Dashboard numbers for a date window, compared with the window before it. */
export function fetchDashboard(start: Date, end: Date) {
  const span = end.getTime() - start.getTime();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  return api<DashboardSummary>('/api/users/me/dashboard-summary', {
    query: {
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      prevStartDate: new Date(start.getTime() - span - 1).toISOString(),
      prevEndDate: new Date(start.getTime() - 1).toISOString(),
      todayStart: todayStart.toISOString(),
      tz: deviceTimeZone(),
    },
  });
}

/** Today's calls, billed calls and talk time for the Calls tab. */
export const useTodayStats = () =>
  useQuery({
    queryKey: ['dashboard', 'today'],
    queryFn: () => {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      return fetchDashboard(start, new Date());
    },
    refetchInterval: 60_000,
  });
