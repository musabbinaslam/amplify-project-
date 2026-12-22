/** Shapes returned by the /api/admin endpoints used by the admin core screens. */

export type AgentStatus = 'AVAILABLE' | 'IN_CALL' | 'RINGING' | 'RESERVED' | 'WRAP_UP' | 'PAUSED' | 'UNKNOWN';

/** An agent who is online right now (overview-lite `agents[]`). */
export type LiveAgent = {
  id: string;
  agentId?: string;
  campaignId?: string | null;
  agencyId?: string | null;
  status?: AgentStatus | string;
  licensedStates?: string[];
  pool?: string;
  /** Falls back to the user id when the profile has no name. */
  displayName?: string;
  phone?: string | null;
  flagged?: boolean;
  flagReason?: string | null;
  paused?: boolean;
};

export type LiveCall = {
  agentId: string;
  callSid?: string | null;
  from?: string | null;
  to?: string | null;
  campaignId?: string | null;
  agencyId?: string | null;
  startedAt?: string | null;
  durationSec?: number;
  status?: AgentStatus | string;
  state?: string;
  agentName?: string;
  phone?: string | null;
};

export type AdminCampaign = {
  id: string;
  label: string;
  /** Seconds before a call bills. */
  buffer: number;
  /** Dollars per billable call. */
  price: number;
  /** Agents may contest charges. */
  allowRefunds?: boolean;
  /** Bills on connection; the buffer is ignored. */
  isRaw?: boolean;
  acaTransferEnabled?: boolean;
  paused?: boolean;
  pauseReason?: string;
};

export type Overview = {
  totalAgents: number;
  /** All-time count of user accounts. */
  totalSignups: number;
  agents: LiveAgent[];
  pool: { available?: string[]; ringing?: string[]; busy?: string[] };
  byCampaign: Record<string, number>;
  campaigns: AdminCampaign[];
  live?: { activeCalls?: number; generatedAt?: string; source?: string; rowCount?: number };
  liveCalls: LiveCall[];
};

export type CampaignControl = { paused?: boolean; reason?: string; updatedBy?: string | null; updatedAtIso?: string };
export type CampaignControls = { campaigns?: Record<string, CampaignControl> };

/** One row of the agent directory (every user account, with stats for the range). */
export type DirectoryAgent = {
  agentId: string;
  agentName?: string | null;
  email?: string | null;
  phone?: string | null;
  role?: string;
  agencyId?: string | null;
  flagged?: boolean;
  flagReason?: string | null;
  paused?: boolean;
  walletBalanceCents?: number | null;
  createdAt?: string | null;
  isMock?: boolean;
  calls: number;
  answeredCalls: number;
  billableCalls: number;
  totalDuration: number;
  /** Dollars. */
  totalCost: number;
  answerRate: number;
  billableRate: number;
  avgHandleTime: number;
};

export type AnalyticsSummary = {
  totalCalls: number;
  answeredCalls?: number;
  missedCalls?: number;
  billableCalls?: number;
  totalDuration?: number;
  totalCost: number;
  answerRate: number;
  billableRate: number;
};

export type AnalyticsDay = { day: string; totalCalls: number; answeredCalls?: number; missedCalls?: number; billableCalls?: number; totalDuration?: number; totalCost?: number };

export type AnalyticsMetrics = {
  calls: number;
  answeredCalls?: number;
  billableCalls?: number;
  totalDuration?: number;
  totalCost: number;
  answerRate: number;
  billableRate: number;
  avgHandleTime?: number;
};

export type CampaignMetrics = AnalyticsMetrics & { campaign: string; campaignLabel?: string };
export type AgentMetrics = AnalyticsMetrics & { agentId: string; agentName?: string; phone?: string | null; walletBalanceCents?: number | null; flagged?: boolean; flagReason?: string | null };

export type AnalyticsBundle = {
  from?: string;
  to?: string;
  summary: AnalyticsSummary;
  byDay: AnalyticsDay[];
  campaigns: CampaignMetrics[];
  agents: AgentMetrics[];
};

export type SignupAnalytics = {
  summary: { signups: number; spendingAgents: number; conversionRate: number; revenue: number; revenuePerSignup: number };
  verticals: { vertical: string; signups: number; spendingAgents: number; revenue: number; conversionRate: number; revenuePerSignup: number; share: number }[];
  byDay: { day: string; total: number }[];
  meta?: { truncated?: boolean };
};

export type AdminCallLog = {
  id: string;
  createdAt?: string;
  agentId?: string;
  callSid?: string | null;
  /** Campaign label in drill-downs, campaign id in call traces (which also send `campaignLabel`). */
  campaign?: string;
  campaignLabel?: string;
  duration?: number;
  status?: string;
  isBillable?: boolean;
  /** Dollars. */
  cost?: number;
  disposition?: string | null;
  recordingUrl?: string | null;
  recordingSid?: string | null;
  refunded?: boolean;
  refundReason?: string | null;
  contestId?: string | null;
  contestStatus?: string | null;
  from?: string | null;
  to?: string | null;
  agentName?: string;
  phone?: string | null;
  forceCharged?: boolean;
  forceChargedAt?: string | null;
  forceChargeCents?: number | null;
};

export type Drilldown = {
  type: 'campaign' | 'agent';
  id: string;
  summary: { calls: number; answerRate: number; billableRate: number };
  outcomes: { completed: number; missed: number; billable: number };
  trend: { day: string; calls: number; answerRate: number; billableRate: number }[];
  recentLogs: AdminCallLog[];
};

export type TraceEvent = {
  id?: string;
  /** Epoch milliseconds. */
  at?: number;
  type: string;
  phone?: string | null;
  state?: string | null;
  campaignId?: string | null;
  agencyId?: string | null;
  available?: boolean;
  to?: string | null;
  agentId?: string | null;
  callSid?: string | null;
  detail?: string | null;
  costCents?: number | null;
  reason?: string | null;
  /** 'call_log' when the event was rebuilt from a stored call log. */
  source?: string;
};

export type TraceAgentMeta = { name?: string; online?: boolean; status?: string; statusLabel?: string; campaignId?: string | null; balanceCents?: number | null };

export type CallTrace = {
  query: { kind: 'phone' | 'sid'; last10?: string | null; e164?: string | null; callSid?: string | null };
  timeline: TraceEvent[];
  timelineSource?: 'redis' | 'call_logs' | 'mixed' | 'empty';
  live: null | { agentId?: string; callSid?: string; campaignId?: string; from?: string; to?: string; startedAt?: string };
  callLogs: AdminCallLog[];
  agentMeta: Record<string, TraceAgentMeta | string>;
};

/** POST /suspicious-agents/:id/force-charge answers 200 for all three outcomes. */
export type ForceChargeResult = {
  success: boolean;
  action?: string;
  alreadyCharged?: boolean;
  amountCents?: number;
  insufficientBalance?: boolean;
  chargeCents?: number;
  currentBalanceCents?: number;
  shortfallCents?: number;
  campaignLabel?: string;
};

export type RangeKey = 'today' | 'yesterday' | '7d' | '30d' | '90d';
export type DateRange = { from: string; to: string; tz: string };
