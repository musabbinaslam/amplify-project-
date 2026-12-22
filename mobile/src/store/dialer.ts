import { create } from 'zustand';
import type { Campaign } from '@/lib/types';
import type { AudioRoute } from '@/services/voice/types';

export type CallState = 'offline' | 'connecting' | 'idle' | 'ringing' | 'active' | 'wrapup';

export type Lead = Record<string, string>;

export type IncomingCall = { callSid: string; from: string; lead: Lead; receivedAt: number };
export type ActiveCall = { sid: string; from: string; lead: Lead; connectedAt: number };
export type PendingDisposition = {
  callSid: string;
  from: string;
  lead: Lead;
  durationSec: number;
  campaignId: string | null;
  campaignLabel: string | null;
  /** Reached the campaign's buffer, so the call is expected to be charged. */
  billable: boolean;
  /** Dollars, when billable. */
  price: number | null;
  endedAt: number;
};

type DialerState = {
  callState: CallState;
  /** Why the last go-live attempt failed or why the agent was taken offline. */
  notice: { code: string; message: string } | null;
  campaign: Campaign | null;
  licensedStates: string[];
  sessionId: string | null;
  wentLiveAt: number | null;
  /** When the server stops holding this phone's place with the app closed. */
  pushPresenceExpiresAt: number | null;
  incoming: IncomingCall | null;
  call: ActiveCall | null;
  muted: boolean;
  held: boolean;
  route: AudioRoute;
  reconnecting: boolean;
  pendingDisposition: PendingDisposition | null;
  /** Agents available across the platform right now (server broadcast). */
  liveAgents: number | null;
  /** Setup wizard draft, kept so the wizard can be left and resumed. */
  draft: { campaign: Campaign | null; states: string[]; micOk: boolean };
  set: (patch: Partial<DialerState>) => void;
  setDraft: (patch: Partial<DialerState['draft']>) => void;
};

export const useDialer = create<DialerState>((set, get) => ({
  callState: 'offline',
  notice: null,
  campaign: null,
  licensedStates: [],
  sessionId: null,
  wentLiveAt: null,
  pushPresenceExpiresAt: null,
  incoming: null,
  call: null,
  muted: false,
  held: false,
  route: 'earpiece',
  reconnecting: false,
  pendingDisposition: null,
  liveAgents: null,
  draft: { campaign: null, states: [], micOk: false },
  set: (patch) => set(patch),
  setDraft: (patch) => set({ draft: { ...get().draft, ...patch } }),
}));

export const isLive = (state: CallState) => state !== 'offline' && state !== 'connecting';
