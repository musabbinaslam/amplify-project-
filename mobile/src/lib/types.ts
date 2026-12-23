export type Role = 'agent' | 'agency_agent' | 'agency_admin' | 'admin' | 'qa' | 'manager' | 'support';

/** users/{uid} as returned by GET /api/users/me. */
export type Profile = {
  role: Role;
  fullName?: string;
  name?: string;
  displayName?: string;
  email?: string;
  bio?: string;
  avatarUrl?: string;
  photoURL?: string;
  brandColor?: string | null;
  onboarding?: { phone?: string; weeklySpend?: string; usedInbound?: string; verticals?: string | string[]; hearAbout?: string; completedAt?: string } | null;
  acceptedTermsVersion?: string | null;
  statePresets?: { id: string; name: string; states: string[] }[];
  licensedStates?: string[];
  averageAp?: number | null;
  personaStatus?: 'unverified' | 'verified' | 'failed';
  agencyId?: string | null;
  agencyRole?: string | null;
  agencyStatus?: 'active' | 'pending' | 'rejected' | 'suspended' | null;
  agencyName?: string | null;
  agencyRejectReason?: string | null;
  flagged?: boolean;
  flagReason?: string | null;
  wallet?: { balance?: number };
  settings?: Record<string, unknown>;
  scriptValues?: Record<string, Record<string, unknown>>;
  referralCode?: string;
  suspiciousWarningActive?: boolean;
  memberSince?: string | null;
  createdAt?: string | null;
};

export type Campaign = {
  id: string;
  label: string;
  /** Dollars per billable call. */
  price: number;
  /** Seconds before a call becomes billable. */
  buffer: number;
  paused?: boolean;
  pauseReason?: string | null;
  locked?: boolean;
  agencyId?: string | null;
  acaTransferEnabled?: boolean;
};

export type CallLog = {
  id: string;
  callSid?: string;
  createdAt?: string;
  timestamp?: string;
  from?: string;
  to?: string;
  duration?: number;
  campaign?: string;
  campaignLabel?: string;
  status?: string;
  isBillable?: boolean;
  /** Dollars. */
  cost?: number;
  type?: 'Inbound' | 'Transfer';
  recordingUrl?: string | null;
  recordingSid?: string | null;
  disposition?: string | null;
  contestId?: string | null;
  contestStatus?: 'pending' | 'approved' | 'denied' | null;
  contestDenyNote?: string | null;
  refunded?: boolean;
  refundReason?: string | null;
  refundAmountCents?: number | null;
  allowRefunds?: boolean;
};

export type WalletTransaction = {
  id: string;
  type: 'credit' | 'debit';
  amountCents: number;
  description?: string;
  source?: 'stripe_checkout' | 'manual' | 'referral_discount' | 'call_refund' | 'call_deduction' | string;
  balanceAfterCents?: number;
  createdAt?: string;
  metadata?: { campaignLabel?: string; campaignId?: string } | null;
};

export type Wallet = { balance: number; transactions: WalletTransaction[] };

export type AppNotification = {
  id: string;
  type: string;
  title: string;
  body?: string;
  priority?: 'low' | 'normal' | 'high';
  read?: boolean;
  createdAt?: unknown;
  createdAtIso?: string;
  linkPath?: string;
  contestId?: string | null;
  walletBalanceCents?: number | null;
};
