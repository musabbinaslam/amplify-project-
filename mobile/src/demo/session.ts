import type { Profile } from '@/lib/types';
import type { SessionUser } from '@/store/auth';

/** Signed-in user for sample-data mode. Admin role so both the agent app and admin can be opened. */
export const demoUser: SessionUser = {
  uid: 'demo-agent',
  email: 'jordan@example.com',
  name: 'Jordan Reyes',
  emailVerified: true,
  hasPassword: true,
  hasGoogle: false,
};

export const demoProfile: Profile = {
  role: 'admin',
  fullName: 'Jordan Reyes',
  email: 'jordan@example.com',
  bio: 'Licensed final expense and Medicare agent. Eight years on the phones.',
  onboarding: { phone: '+1 (555) 010-4477', weeklySpend: '$1,000 - $2,500', usedInbound: 'Yes', verticals: ['Final Expense', 'Medicare'], hearAbout: 'Referral', completedAt: '2026-03-02T15:00:00.000Z' },
  acceptedTermsVersion: '2026-07-01',
  licensedStates: ['TX', 'FL', 'GA', 'NC', 'OH', 'AZ'],
  statePresets: [{ id: 'p1', name: 'South', states: ['TX', 'FL', 'GA', 'NC'] }],
  averageAp: 1150,
  personaStatus: 'verified',
  flagged: false,
  wallet: { balance: 41250 },
  settings: { micGain: 100, speakerVolume: 60, noiseSuppression: true, echoCancellation: true },
  scriptValues: {},
  referralCode: 'AGENT-7K2M9Q',
  memberSince: '2026-03-02T15:00:00.000Z',
  createdAt: '2026-03-02T15:00:00.000Z',
};
