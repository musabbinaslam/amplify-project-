import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type ReferralStatus = 'pending' | 'qualified' | 'live' | 'discount_applied' | 'blocked' | 'reversed';

export type Referee = {
  refereeUid: string;
  /** Masked by the server. */
  refereeName: string | null;
  refereeEmail: string | null;
  status: ReferralStatus | string;
  signupAt: string | null;
};

export type Referrals = {
  code: string;
  shareUrl: string;
  shareText: string;
  stats: { signups: number; qualified: number; pending: number; monthCount: number };
  recent: Referee[];
  config: { discountPercent: number; expiryDays: number; maxReferralsPerMonth: number };
};

export type Discount = { hasDiscount: boolean; percent: number; expiresAt: string | null; expired: boolean; used: boolean };

export const useReferrals = () => useQuery({ queryKey: ['referrals'], queryFn: () => api<Referrals>('/api/referrals/me') });

export const useReferralDiscount = () => useQuery({ queryKey: ['referral-discount'], queryFn: () => api<Discount>('/api/referrals/discount/status') });

type Tone = 'green' | 'yellow' | 'cyan' | 'red' | 'neutral';

export const STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'yellow' },
  qualified: { label: 'Qualified', tone: 'green' },
  live: { label: 'Live', tone: 'green' },
  discount_applied: { label: 'Discount Applied', tone: 'cyan' },
  blocked: { label: 'Blocked', tone: 'red' },
  reversed: { label: 'Reversed', tone: 'red' },
};
