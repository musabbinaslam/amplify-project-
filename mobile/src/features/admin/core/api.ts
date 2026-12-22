import { useCallback, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import type {
  AdminCampaign,
  AnalyticsBundle,
  CallTrace,
  CampaignControls,
  DateRange,
  DirectoryAgent,
  Drilldown,
  ForceChargeResult,
  Overview,
  SignupAnalytics,
} from './types';

const enc = encodeURIComponent;

/* ── Queries ───────────────────────────────────────────────── */

/** Live pool, live calls and the campaign list. `pollMs` turns on polling (the website polls every 15 s). */
export const useOverview = (pollMs?: number | false) =>
  useQuery({
    queryKey: ['admin', 'overview'],
    // Stamp the arrival time so call timers can keep ticking between polls.
    queryFn: async () => ({ ...(await api<Overview>('/api/admin/overview-lite')), receivedAt: Date.now() }),
    staleTime: 10_000,
    refetchInterval: pollMs || false,
  });

export type OverviewData = Overview & { receivedAt: number };

export const useCampaignControls = () =>
  useQuery({ queryKey: ['admin', 'campaign-controls'], queryFn: async () => (await api<CampaignControls>('/api/admin/campaign-controls')).campaigns ?? {} });

/** Every user account with call stats for the range. The API has no paging or search; both happen on the phone. */
export const useAgentsDirectory = (range: DateRange) =>
  useQuery({
    queryKey: ['admin', 'agents', range.from, range.to, range.tz],
    queryFn: async () => (await api<{ agents: DirectoryAgent[] }>('/api/admin/agents', { query: range })).agents ?? [],
    staleTime: 60_000,
  });

export const useAnalyticsBundle = (range: DateRange, pollMs?: number) =>
  useQuery({
    queryKey: ['admin', 'bundle', range.from, range.to, range.tz],
    queryFn: () => api<AnalyticsBundle>('/api/admin/analytics-bundle', { query: range }),
    staleTime: 60_000,
    refetchInterval: pollMs || false,
  });

export const useSignupAnalytics = (range: DateRange) =>
  useQuery({
    queryKey: ['admin', 'signups', range.from, range.to, range.tz],
    queryFn: () => api<SignupAnalytics>('/api/admin/signup-analytics', { query: range }),
    staleTime: 60_000,
  });

export const useDrilldown = (type: 'campaign' | 'agent', id: string | null | undefined, range: DateRange) =>
  useQuery({
    queryKey: ['admin', 'drilldown', type, id, range.from, range.to, range.tz],
    queryFn: () => api<Drilldown>('/api/admin/analytics-drilldown', { query: { type, id: id ?? '', ...range } }),
    enabled: Boolean(id),
    staleTime: 30_000,
  });

/** The contests list is capped at 50 by the request, so 50 means "50 or more". */
export const CONTEST_COUNT_CAP = 50;

type CountKind = 'contests' | 'suspicious' | 'ai-flags' | 'support' | 'agencies';

const countFetchers: Record<CountKind, () => Promise<number>> = {
  contests: async () => (await api<{ contests?: unknown[] }>('/api/admin/call-contests', { query: { status: 'pending', limit: CONTEST_COUNT_CAP } })).contests?.length ?? 0,
  suspicious: async () => (await api<{ agents?: unknown[] }>('/api/admin/suspicious-agents')).agents?.length ?? 0,
  'ai-flags': async () => Number((await api<{ pending?: number }>('/api/admin/qa-reviews/pending-count')).pending ?? 0),
  support: async () => Number((await api<{ waiting?: number }>('/api/support-desk/kpis', { query: { lite: 1 } })).waiting ?? 0),
  agencies: async () => (await api<{ agencies?: unknown[] }>('/api/admin/agencies', { query: { status: 'pending' } })).agencies?.length ?? 0,
};

/** Pending-work counter for a badge. A failed count is simply not shown (`data` stays undefined). */
export const usePendingCount = (kind: CountKind) =>
  useQuery({ queryKey: ['admin', 'counts', kind], queryFn: countFetchers[kind], staleTime: 30_000, retry: false });

/** Refetch when the screen comes back into view (other admin screens change these numbers). */
export function useRefetchOnFocus(refetch: () => unknown) {
  const first = useRef(true);
  const ref = useRef(refetch);
  useEffect(() => {
    ref.current = refetch;
  });
  useFocusEffect(
    useCallback(() => {
      if (first.current) first.current = false;
      else ref.current();
    }, []),
  );
}

export const fetchCallTrace = (q: string) => api<CallTrace>('/api/admin/call-trace', { query: { q: q.trim() } });

/* ── Mutations ─────────────────────────────────────────────── */

const invalidate = (...keys: unknown[][]) => Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));

const refreshAgents = () => invalidate(['admin', 'agents'], ['admin', 'overview'], ['admin', 'bundle']);

export async function setAgentPaused(agentId: string, paused: boolean) {
  const out = await api<{ success: boolean; paused: boolean }>(`/api/admin/agents/${enc(agentId)}/pause`, { method: 'PATCH', body: { paused } });
  await refreshAgents();
  return out;
}

/** Removes the agent from the pool, blocks go-live and tells them why. */
export async function flagAgent(agentId: string, reason: string) {
  // A plain object: api() serializes it once. (The website stringifies twice and the reason is lost.)
  const out = await api<{ success: boolean }>(`/api/admin/agents/${enc(agentId)}/flag`, { method: 'POST', body: { reason } });
  await refreshAgents();
  return out;
}

/** The backend calls this "resume"; it lifts a flag (it does not unpause). */
export async function liftAgentFlag(agentId: string) {
  const out = await api<{ success: boolean }>(`/api/admin/agents/${enc(agentId)}/resume`, { method: 'POST' });
  await refreshAgents();
  return out;
}

export async function forceRemoveAgent(agentId: string) {
  const out = await api<{ success: boolean }>(`/api/admin/agents/${enc(agentId)}/force-remove`, { method: 'POST' });
  await invalidate(['admin', 'overview']);
  return out;
}

export async function setSupportRole(uid: string, role: 'support' | 'agent') {
  const out = await api<{ uid: string; role: string }>(`/api/admin/users/${enc(uid)}/support-role`, { method: 'PATCH', body: { role } });
  await invalidate(['admin', 'agents']);
  return out;
}

export async function setCampaignPaused(campaignId: string, paused: boolean, reason: string) {
  const out = await api<CampaignControls>(`/api/admin/campaign-controls/${enc(campaignId)}`, { method: 'PATCH', body: { paused, reason: reason.trim().slice(0, 280) } });
  queryClient.setQueryData(['admin', 'campaign-controls'], out.campaigns ?? {});
  await invalidate(['admin', 'overview'], ['campaigns']);
  return out;
}

export type CampaignInput = Required<Pick<AdminCampaign, 'id' | 'label' | 'buffer' | 'price' | 'allowRefunds' | 'isRaw' | 'acaTransferEnabled'>>;

/** Creates the campaign when the id is new, otherwise updates it. */
export async function saveCampaign(input: CampaignInput) {
  const out = await api<{ success: boolean; isNew: boolean; campaign: AdminCampaign }>('/api/admin/campaigns', { method: 'POST', body: input });
  await invalidate(['admin', 'overview'], ['campaigns']);
  return out;
}

export async function deleteCampaign(campaignId: string) {
  const out = await api<{ success: boolean; deleted: string }>(`/api/admin/campaigns/${enc(campaignId)}`, { method: 'DELETE' });
  await invalidate(['admin', 'overview'], ['admin', 'campaign-controls'], ['campaigns']);
  return out;
}

export async function refundCall(agentId: string, callLogId: string, reason: string) {
  const out = await api<{ success: boolean; newBalance?: number; refundAmountCents?: number }>('/api/admin/call-logs/refund', { method: 'POST', body: { agentId, callLogId, reason } });
  await invalidate(['admin', 'drilldown'], ['admin', 'agents'], ['admin', 'bundle']);
  return out;
}

export async function setCallDisposition(agentId: string, callLogId: string, disposition: string) {
  const out = await api<{ success: boolean }>(`/api/admin/users/${enc(agentId)}/call-logs/${enc(callLogId)}/disposition`, { method: 'PATCH', body: { disposition } });
  await invalidate(['admin', 'drilldown']);
  return out;
}

/** Charges one call price. Always check `insufficientBalance`: that case also answers 200. */
export const forceCharge = (agentId: string, campaignId?: string | null, callSid?: string | null) =>
  api<ForceChargeResult>(`/api/admin/suspicious-agents/${enc(agentId)}/force-charge`, { method: 'POST', body: { ...(campaignId ? { campaignId } : null), ...(callSid ? { callSid } : null) } });

export const dismissSuspicious = (agentId: string) => api<{ success: boolean }>(`/api/admin/suspicious-agents/${enc(agentId)}/dismiss`, { method: 'POST' });
