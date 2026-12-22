import type { DemoHandler } from './util';
import type { Campaign, WalletTransaction } from '@/lib/types';
import { demoProfile } from './session';
import { daysAgo, minutesAgo } from './util';

export const demoCampaigns: Campaign[] = [
  { id: 'fe_inbounds', label: 'FE Inbounds', price: 25, buffer: 10 },
  { id: 'fe_inbounds_short', label: 'FE Inbounds (Short)', price: 18, buffer: 30 },
  { id: 'fe_tv_calls', label: 'FE TV Calls', price: 40, buffer: 60 },
  { id: 'medicare_transfers', label: 'Medicare Transfers', price: 35, buffer: 90 },
  { id: 'medicare_inbound_2', label: 'Medicare Inbounds', price: 30, buffer: 60, paused: true, pauseReason: 'Paused by admin until Monday' },
  { id: 'aca_transfers', label: 'ACA Transfers', price: 22, buffer: 120, acaTransferEnabled: true },
];

/** Mutable so top-ups and call charges show up during a demo session. */
export const demoWallet: { balance: number; transactions: WalletTransaction[] } = {
  balance: 41250,
  transactions: [
    { id: 't1', type: 'debit', amountCents: 2500, description: 'FE Inbounds call', source: 'call_deduction', balanceAfterCents: 41250, createdAt: minutesAgo(42) },
    { id: 't2', type: 'debit', amountCents: 2500, description: 'FE Inbounds call', source: 'call_deduction', balanceAfterCents: 43750, createdAt: minutesAgo(95) },
    { id: 't3', type: 'credit', amountCents: 2500, description: 'Contest approved: call disconnected', source: 'call_refund', balanceAfterCents: 46250, createdAt: daysAgo(1, 16, 20) },
    { id: 't4', type: 'credit', amountCents: 50000, description: 'Wallet top-up', source: 'stripe_checkout', balanceAfterCents: 43750, createdAt: daysAgo(1, 9, 2) },
    { id: 't5', type: 'debit', amountCents: 3500, description: 'Medicare Transfers call', source: 'call_deduction', balanceAfterCents: -6250, createdAt: daysAgo(2, 15, 41) },
    { id: 't6', type: 'debit', amountCents: 2500, description: 'FE Inbounds call', source: 'call_deduction', balanceAfterCents: -2750, createdAt: daysAgo(2, 11, 13) },
  ],
};

export const coreHandlers: DemoHandler[] = [
  { path: '/api/users/me', handle: () => ({ ...demoProfile, wallet: { balance: demoWallet.balance } }) },
  {
    method: 'PATCH',
    path: '/api/users/me',
    handle: ({ body }) => Object.assign(demoProfile, body ?? {}),
  },
  { path: '/api/users/me/campaigns', handle: () => ({ campaigns: demoCampaigns, agencyId: null }) },
  { path: '/api/stripe/wallet', handle: () => demoWallet },
  { method: 'POST', path: '/api/voice/token', handle: () => ({ token: 'demo-voice-token', identity: 'demo-agent' }) },
  {
    method: 'PATCH',
    path: /^\/api\/voice\/logs\/([^/]+)$/,
    handle: () => ({ success: true, message: 'Disposition saved' }),
  },
  { method: 'POST', path: '/api/users/accept-terms', handle: ({ body }) => ({ success: true, acceptedTermsVersion: body?.version }) },
  { path: '/api/users/me/maintenance', handle: () => ({ maintenance: { active: false } }) },
];
