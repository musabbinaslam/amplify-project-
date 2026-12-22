import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';

// ── Shared ──────────────────────────────────────────────────────────────────

export type AdminCampaign = { id: string; label: string; buffer: number; price: number; paused?: boolean };
export type OverviewLite = {
  campaigns?: AdminCampaign[];
  liveCalls?: { agentId: string; agencyId?: string | null; campaignId?: string | null }[];
  agents?: { id?: string; agentId?: string; agencyId?: string | null }[];
};

/** Campaign list and live calls. Screens treat a failure as "no extra detail", never as a blocker. */
export const useOverviewLite = () =>
  useQuery({ queryKey: ['admin', 'overview-lite'], queryFn: () => api<OverviewLite>('/api/admin/overview-lite'), staleTime: 60_000 });

/** Marks every admin query stale without refetching screens that are not open. */
export const touchAdmin = () => queryClient.invalidateQueries({ queryKey: ['admin'], refetchType: 'none' });

// ── Charge contests ─────────────────────────────────────────────────────────

export type ContestStatus = 'pending' | 'approved' | 'denied';
export type ContestFilter = ContestStatus | 'all';
export type ProofFile = { proofId?: string; name?: string; mimeType?: string; sizeBytes?: number; url?: string };
export type Contest = {
  id: string;
  agentId: string;
  agentName?: string;
  callLogId?: string;
  callSid?: string;
  callerPhone?: string;
  campaign?: string;
  campaignLabel?: string;
  duration?: number;
  /** Dollars. */
  cost?: number;
  isBillable?: boolean;
  recordingUrl?: string | null;
  recordingSid?: string | null;
  status: ContestStatus;
  agentReason?: string;
  category?: string;
  proofFiles?: ProofFile[];
  submittedAt?: string;
  reviewedAt?: string | null;
  adminNote?: string | null;
  refundAmountCents?: number | null;
};

export const contestsKey = (filter: ContestFilter) => ['admin', 'contests', filter] as const;
export const listContests = async (filter: ContestFilter) =>
  (await api<{ contests: Contest[] }>('/api/admin/call-contests', { query: { status: filter, limit: 50 } })).contests ?? [];
/** The two endpoints name the note differently: `reason` to approve, `adminNote` to deny. */
export const approveContest = (id: string, reason: string) =>
  api<{ success: boolean; refundAmountCents?: number }>(`/api/admin/call-contests/${id}/approve`, { method: 'POST', body: { reason } });
export const denyContest = (id: string, adminNote: string) => api<{ success: boolean }>(`/api/admin/call-contests/${id}/deny`, { method: 'POST', body: { adminNote } });

// ── Suspicious drops ────────────────────────────────────────────────────────

export type FlaggedLog = {
  id?: string;
  callSid?: string;
  from?: string;
  duration?: number;
  campaign?: string;
  campaignLabel?: string;
  recordingUrl?: string | null;
  recordingSid?: string | null;
  timestamp?: string | null;
};
export type SuspiciousAgent = {
  agentId: string;
  agentName?: string;
  email?: string | null;
  suspiciousDropCount?: number;
  suspiciousDropDate?: string | null;
  flaggedLogs?: FlaggedLog[];
  todayCallTotal?: number;
};
export type ForceChargeResult = {
  success: boolean;
  alreadyCharged?: boolean;
  amountCents?: number;
  /** Sent with HTTP 200 when the wallet cannot cover the charge. */
  insufficientBalance?: boolean;
  shortfallCents?: number;
  campaignLabel?: string;
};

export const suspiciousKey = ['admin', 'suspicious'] as const;
export const listSuspicious = async () => (await api<{ agents: SuspiciousAgent[] }>('/api/admin/suspicious-agents')).agents ?? [];
export const dismissSuspicious = (agentId: string) => api(`/api/admin/suspicious-agents/${agentId}/dismiss`, { method: 'POST' });
export const forceCharge = (agentId: string, campaignId: string | null, callSid: string | null) =>
  api<ForceChargeResult>(`/api/admin/suspicious-agents/${agentId}/force-charge`, { method: 'POST', body: { campaignId, callSid } });
export const flagAgent = (agentId: string, reason: string) => api(`/api/admin/agents/${agentId}/flag`, { method: 'POST', body: { reason } });

// ── AI flags ────────────────────────────────────────────────────────────────

export type QaStatus = 'pending_review' | 'processing' | 'confirmed' | 'dismissed' | 'clear';
export type QaViolation = { ruleId?: string; ruleName?: string; severity?: 'low' | 'medium' | 'high'; quote?: string; timestampSec?: number | null; confidence?: number | null };
export type QaReview = {
  id: string;
  callLogId?: string;
  agentId: string;
  agentName?: string;
  agentFlagged?: boolean;
  campaign?: string;
  campaignLabel?: string;
  duration?: number;
  recordingUrl?: string | null;
  recordingSid?: string | null;
  createdAt?: string;
  qaAudioReview?: {
    status?: QaStatus;
    summary?: string;
    transcript?: string;
    violations?: QaViolation[];
    model?: string;
    source?: string;
    generatedAt?: string;
    review?: { by?: string; at?: string; note?: string } | null;
  };
};
export type QaPage = { reviews: QaReview[]; page: number; total: number; totalPages: number };
export type QaPipeline = {
  state: 'disabled' | 'missing_key' | 'no_rules' | 'analyzing' | 'working' | 'idle';
  /** Effective switch: runtime toggle AND server config. */
  aiFlagsGeminiEnabled?: boolean;
  aiFlagsEnvLocked?: boolean;
  model?: string;
  activeRuleCount?: number;
  counts?: { processing?: number; pending?: number; clear?: number; confirmed?: number; dismissed?: number };
};

export const QA_PAGE_SIZE = 20;
export const qaKey = (status: QaStatus, page: number) => ['admin', 'qa', status, page] as const;
export const qaStatusKey = ['admin', 'qa-status'] as const;
export const listQaReviews = (status: QaStatus, page: number) => api<QaPage>('/api/admin/qa-reviews', { query: { status, limit: QA_PAGE_SIZE, page } });
export const getQaPipeline = () => api<QaPipeline>('/api/admin/qa-reviews/status');
export const setQaEnabled = (enabled: boolean) => api<{ success: boolean; enabled?: boolean; envLocked?: boolean }>('/api/admin/qa-reviews/enabled', { method: 'PATCH', body: { enabled } });
export const reviewQa = (action: 'confirm' | 'dismiss', r: QaReview, note: string) =>
  api(`/api/admin/qa-reviews/${r.agentId}/${r.callLogId || r.id}/${action}`, { method: 'POST', body: { note } });
export const reanalyzeQa = (r: QaReview) =>
  api<{ started?: boolean; message?: string }>(`/api/admin/qa-reviews/${r.agentId}/${r.callLogId || r.id}/reanalyze`, { method: 'POST', body: {} });

// ── Agencies ────────────────────────────────────────────────────────────────

export type AgencyStatus = 'active' | 'suspended' | 'pending' | 'rejected';
export type Agency = {
  id: string;
  name: string;
  slug?: string;
  status: AgencyStatus;
  lockedCampaignIds?: string[];
  rejectReason?: string | null;
  createdAt?: string;
  createdByUid?: string | null;
  agentCount?: number;
  application?: {
    founderUid?: string;
    founderName?: string;
    founderEmail?: string;
    phone?: string;
    weeklySpend?: string;
    usedInbound?: string;
    verticals?: string | string[];
    hearAbout?: string;
    website?: string;
    submittedAt?: string;
  } | null;
};
export type AgencyMember = { uid: string; email?: string | null; name?: string | null; role?: string };
export type AgencyInvite = { code: string | null; shareUrl: string | null; joinUrl: string | null };

export const agenciesKey = ['admin', 'agencies'] as const;
export const listAgencies = async () => (await api<{ agencies: Agency[] }>('/api/admin/agencies')).agencies ?? [];
export const createAgency = (body: { name: string; slug?: string }) => api<{ agency: Agency }>('/api/admin/agencies', { method: 'POST', body });
export const patchAgency = (id: string, body: { name?: string; status?: AgencyStatus }) => api<{ agency: Agency }>(`/api/admin/agencies/${id}`, { method: 'PATCH', body });
export const deleteAgency = (id: string) => api<{ unlockedCampaignIds?: string[]; updatedRouteIds?: string[] }>(`/api/admin/agencies/${id}`, { method: 'DELETE' });
export const approveAgency = (id: string) => api<{ agency: Agency }>(`/api/admin/agencies/${id}/approve`, { method: 'POST', body: {} });
export const rejectAgency = (id: string, reason: string) => api<{ agency: Agency }>(`/api/admin/agencies/${id}/reject`, { method: 'POST', body: reason ? { reason } : {} });
/** Also marks the campaigns as agency-exclusive in pricing, which a plain PATCH does not. */
export const lockAgencyCampaigns = (id: string, lockedCampaignIds: string[]) =>
  api<{ agency: Agency }>(`/api/admin/agencies/${id}/lock-campaigns`, { method: 'POST', body: { lockedCampaignIds } });
export const listAgencyMembers = async (id: string) => (await api<{ members: AgencyMember[] }>(`/api/admin/agencies/${id}/members`)).members ?? [];
export const removeAgencyMember = (id: string, uid: string) => api(`/api/admin/agencies/${id}/members/${uid}`, { method: 'DELETE' });
export const getAgencyInvite = (id: string) => api<AgencyInvite>(`/api/admin/agencies/${id}/invite`);

// ── Phone routing ───────────────────────────────────────────────────────────

export type PhoneRoute = { id: string; phoneE164: string; campaignId: string; label?: string; active?: boolean; agencyId?: string | null };

export const routesKey = ['admin', 'dids'] as const;
export const listRoutes = async () => (await api<{ dids: PhoneRoute[] }>('/api/admin/dids')).dids ?? [];
export const createRoute = (body: Omit<PhoneRoute, 'id'>) => api<PhoneRoute>('/api/admin/dids', { method: 'POST', body });
export const patchRoute = (id: string, body: Partial<Pick<PhoneRoute, 'active' | 'agencyId'>>) => api<PhoneRoute>(`/api/admin/dids/${id}`, { method: 'PATCH', body });
export const deleteRoute = (id: string) => api(`/api/admin/dids/${id}`, { method: 'DELETE' });

// ── Notifications ───────────────────────────────────────────────────────────

export type Priority = 'low' | 'normal' | 'high';
export type Broadcast = {
  id: string;
  type?: 'admin_broadcast' | 'maintenance' | string;
  title?: string;
  body?: string;
  priority?: Priority;
  revoked?: boolean;
  recipientCount?: number;
  createdAtIso?: string;
  createdAt?: unknown;
  expiresAt?: string | null;
};
export type Maintenance = { active?: boolean; title?: string; message?: string; startsAt?: string | null; endsAt?: string | null };
export type LiteUser = { id: string; name?: string; email?: string | null };
export type NotificationDraft = { title: string; body: string; priority: Priority; expiresAt?: string };

export const broadcastsKey = ['admin', 'broadcasts'] as const;
export const maintenanceKey = ['admin', 'maintenance'] as const;
export const listBroadcasts = async () => (await api<{ rows: Broadcast[] }>('/api/admin/notifications/broadcasts', { query: { limit: 100 } })).rows ?? [];
export const sendBroadcast = (body: NotificationDraft) => api<{ recipientCount?: number }>('/api/admin/notifications/broadcast', { method: 'POST', body });
export const sendTargeted = (body: NotificationDraft & { userIds: string[] }) => api<{ recipientCount?: number }>('/api/admin/notifications/targeted', { method: 'POST', body });
export const patchBroadcast = (id: string, body: { title: string; body: string; priority: Priority }) => api(`/api/admin/notifications/broadcasts/${id}`, { method: 'PATCH', body });
export const revokeBroadcast = (id: string) => api<{ removedCount?: number }>(`/api/admin/notifications/broadcasts/${id}`, { method: 'DELETE' });
export const getMaintenance = async () => (await api<{ maintenance: Maintenance }>('/api/admin/maintenance')).maintenance ?? {};
export const patchMaintenance = (body: Required<Maintenance>) => api<{ maintenance: Maintenance }>('/api/admin/maintenance', { method: 'PATCH', body });
export const listUsersLite = async () => (await api<{ users: LiteUser[] }>('/api/admin/users/all-lite')).users ?? [];
