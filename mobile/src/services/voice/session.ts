import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { api, ApiError } from '@/lib/api';
import { queryClient } from '@/lib/queryClient';
import type { Campaign } from '@/lib/types';
import { useAuth } from '@/store/auth';
import { useDialer, type Lead, type PendingDisposition } from '@/store/dialer';
import { toast } from '@/store/toast';
import { getSocket, waitForEvent, whenConnected } from '@/services/socket';
import { voiceDriver } from './driver';
import type { VoiceCall, VoiceInvite } from './types';

/**
 * Calling session: takes the agent live, keeps the server informed, and turns
 * Twilio call events into dialer state. Mirrors the web dialer
 * (frontend/src/services/twilioService.js) with one difference: the phone's
 * place in the pool is held by push presence, so the socket may drop while the
 * app is in the background and is re-attached with agent:resume on return.
 */

const SESSION_KEY = 'callsflow:live-session';
const DISPOSITION_KEY = 'callsflow:pending-disposition';
/** The last campaign and states the agent went live with, so going live again is one tap. */
const LAST_SETUP_KEY = 'callsflow:last-setup';
const PENDING_OFFLINE_KEY = 'callsflow:pending-go-offline';
const HEARTBEAT_MS = 10_000;
const WRAP_UP_LIMIT_MS = 10 * 60 * 1000; // server drops WRAP_UP after 10 minutes

type StoredSession = { uid: string; sessionId: string; campaign: Campaign; licensedStates: string[]; wentLiveAt: number };
type PendingOffline = { uid: string; sessionId: string };

let uid: string | null = null;
let started = false;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let lastToken: string | null = null;
let currentInvite: VoiceInvite | null = null;
let currentCall: VoiceCall | null = null;
let cleanups: (() => void)[] = [];

const dialer = () => useDialer.getState();
const patch = (p: Parameters<ReturnType<typeof useDialer.getState>['set']>[0]) => dialer().set(p);

const leadFrom = (params: Record<string, string>): Lead => {
  const lead: Lead = {};
  for (const [key, value] of Object.entries(params ?? {})) {
    if (key.startsWith('lead_') && value) lead[key.slice(5)] = String(value);
  }
  return lead;
};

// ── Server presence ─────────────────────────────────────────────────────────

function startHeartbeat() {
  stopHeartbeat();
  const beat = () => {
    const { sessionId, callState } = dialer();
    const socket = getSocket();
    if (!uid || !sessionId || callState === 'offline' || !socket.connected) return;
    socket.emit('agent:heartbeat', { agentId: uid, sessionId });
  };
  beat();
  heartbeat = setInterval(beat, HEARTBEAT_MS);
}

function stopHeartbeat() {
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
}

async function readPendingOffline(): Promise<PendingOffline | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_OFFLINE_KEY);
    const pending = raw ? (JSON.parse(raw) as PendingOffline) : null;
    if (!pending?.uid || !pending?.sessionId) return null;
    return pending;
  } catch {
    return null;
  }
}

async function clearPendingOffline() {
  await AsyncStorage.removeItem(PENDING_OFFLINE_KEY).catch(() => {});
}

/** Deliver a go-offline that could not reach the server. Same signed-in uid only. */
async function flushPendingOffline() {
  const pending = await readPendingOffline();
  if (!pending || pending.uid !== uid) return;
  const socket = getSocket();
  if (!socket.connected) return;
  socket.emit('agent:go_offline', { agentId: pending.uid, sessionId: pending.sessionId });
  await clearPendingOffline();
}

async function fetchVoiceToken(campaignId: string) {
  const out = await api<{ token: string }>('/api/voice/token', {
    method: 'POST',
    body: { identity: uid, campaign: campaignId, ...(voiceDriver.platform ? { platform: voiceDriver.platform } : null) },
  });
  lastToken = out.token;
  return out.token;
}

/** Stops receiving calls on this device and forgets the session. */
async function goLocalOffline(notice: { code: string; message: string } | null = null) {
  stopHeartbeat();
  const campaignId = dialer().campaign?.id;
  currentInvite = null;
  patch({
    callState: 'offline',
    sessionId: null,
    wentLiveAt: null,
    pushPresenceExpiresAt: null,
    incoming: null,
    notice,
  });
  await AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
  try {
    const token = lastToken ?? (campaignId ? await fetchVoiceToken(campaignId) : null);
    if (token) await voiceDriver.unregister(token);
  } catch {
    // Unregistering is best effort: the server no longer routes calls to this agent.
  }
  lastToken = null;
}

// ── Going live ──────────────────────────────────────────────────────────────

export async function goLive(campaign: Campaign, licensedStates: string[]) {
  if (!uid) throw new Error('Sign in again to go live.');
  if (dialer().callState !== 'offline') return;
  patch({ callState: 'connecting', notice: null });

  const fail = (code: string, message: string) => {
    patch({ callState: 'offline', notice: { code, message }, sessionId: null });
    return new GoLiveError(code, message);
  };

  try {
    if (!voiceDriver.supported) throw fail('UNSUPPORTED', 'Calls work in the CallsFlow iPhone and Android apps, not in this web preview.');
    const { microphone } = await voiceDriver.prepare();
    if (!microphone) throw fail('MIC_DENIED', 'CallsFlow needs the microphone to take calls. Allow it in your phone’s Settings, then try again.');

    const socket = await whenConnected();
    // Discard before go_live: a late go_offline for an old session still clears socket.agentId.
    const leftover = await readPendingOffline();
    if (leftover?.uid === uid) await clearPendingOffline();
    const sessionId = `${uid}:${Crypto.randomUUID()}`;
    const profile = useAuth.getState().profile;

    const pending = waitForEvent<{ code?: string; message?: string }>(['agent:live_pending', 'agent:go_live_error'], 15_000);
    socket.emit('agent:go_live', {
      campaign: campaign.id,
      agentId: uid,
      licensedStates,
      sessionId,
      agencyId: profile?.agencyId ?? null,
      client: 'mobile',
      presence: 'push',
    });
    const first = await pending;
    if (first.event === 'agent:go_live_error') throw fail(first.payload.code ?? 'GO_LIVE_ERROR', first.payload.message ?? 'Could not go live.');

    let token: string;
    try {
      token = await fetchVoiceToken(campaign.id);
    } catch (err) {
      const code = err instanceof ApiError && err.code ? err.code : 'TOKEN_ERROR';
      throw fail(code, (err as Error).message || 'Could not start calling. Try again.');
    }
    try {
      await voiceDriver.register(token);
    } catch (err) {
      throw fail('REGISTER_FAILED', `This phone could not register for calls. ${(err as Error).message ?? ''}`.trim());
    }

    const confirmed = waitForEvent<{ code?: string; message?: string; pushPresenceExpiresAt?: number }>(['agent:live_confirmed', 'agent:go_live_error'], 12_000);
    socket.emit('agent:pool_ready');
    const second = await confirmed;
    if (second.event === 'agent:go_live_error') {
      await voiceDriver.unregister(token).catch(() => {});
      throw fail(second.payload.code ?? 'GO_LIVE_ERROR', second.payload.message ?? 'Could not go live.');
    }

    const wentLiveAt = Date.now();
    patch({
      callState: 'idle',
      campaign,
      licensedStates,
      sessionId,
      wentLiveAt,
      pushPresenceExpiresAt: second.payload.pushPresenceExpiresAt ?? null,
      notice: null,
    });
    const stored: StoredSession = { uid, sessionId, campaign, licensedStates, wentLiveAt };
    await AsyncStorage.multiSet([
      [SESSION_KEY, JSON.stringify(stored)],
      [LAST_SETUP_KEY, JSON.stringify({ uid, campaign, licensedStates })],
    ]).catch(() => {});
    startHeartbeat();
  } catch (err) {
    if (err instanceof GoLiveError) throw err;
    throw fail('GO_LIVE_ERROR', (err as Error).message || 'Could not go live. Try again.');
  }
}

export class GoLiveError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function goOffline() {
  const { sessionId, callState } = dialer();
  if (callState === 'active' || callState === 'ringing') return; // finish the call first
  const socket = getSocket();
  if (uid && sessionId) {
    try {
      const s = socket.connected ? socket : await whenConnected(6000);
      s.emit('agent:go_offline', { agentId: uid, sessionId });
    } catch {
      await AsyncStorage.setItem(PENDING_OFFLINE_KEY, JSON.stringify({ uid, sessionId })).catch(() => {});
      toast.error('No connection. You will go offline on the server when it returns.');
    }
  }
  await clearPendingDisposition();
  await goLocalOffline();
}

/** Re-attach to a session that outlived the socket (app was in the background or restarted). */
async function resume(): Promise<boolean> {
  const { sessionId, callState } = dialer();
  if (!uid || !sessionId || callState === 'offline' || callState === 'connecting') return false;
  const socket = getSocket();
  if (!socket.connected) return false;
  const answer = waitForEvent<{ reason?: string; pushPresenceExpiresAt?: number }>(['agent:resumed', 'agent:resume_failed'], 10_000);
  socket.emit('agent:resume', { agentId: uid, sessionId });
  try {
    const out = await answer;
    if (out.event === 'agent:resumed') {
      patch({ pushPresenceExpiresAt: out.payload.pushPresenceExpiresAt ?? null });
      startHeartbeat();
      return true;
    }
    if (currentCall) return true; // never drop a live call over a presence mismatch
    await clearPendingDisposition();
    await goLocalOffline({
      code: 'SESSION_ENDED',
      message:
        out.payload.reason === 'expired'
          ? 'You were away for a long time, so you were taken offline. Go live again when you are ready.'
          : 'You are offline. Go live again when you are ready.',
    });
    return false;
  } catch {
    return false; // server did not answer: keep local state, the next reconnect retries
  }
}

// ── Calls ───────────────────────────────────────────────────────────────────

function emitCallEvent(event: 'agent:call_incoming' | 'agent:call_accepted', callSid: string, from: string) {
  const { sessionId, campaign } = dialer();
  const socket = getSocket();
  if (!socket.connected || !uid) return;
  socket.emit(event, { agentId: uid, sessionId, callSid, from, to: `client:${uid}`, campaignId: campaign?.id });
}

function release() {
  const { sessionId } = dialer();
  const socket = getSocket();
  if (socket.connected) socket.emit('agent:release', { sessionId });
}

function adoptInvite(invite: VoiceInvite) {
  const state = dialer();
  // Not ready for a call: wrapping up the last one, already on one, or offline.
  if (state.pendingDisposition || currentCall || currentInvite || state.callState === 'offline' || state.callState === 'connecting') {
    invite.reject().catch(() => {});
    return;
  }
  currentInvite = invite;
  patch({ callState: 'ringing', incoming: { callSid: invite.callSid, from: invite.from, lead: leadFrom(invite.customParameters), receivedAt: Date.now() } });
  emitCallEvent('agent:call_incoming', invite.callSid, invite.from);

  const clear = (announce: boolean) => {
    if (currentInvite !== invite) return;
    currentInvite = null;
    patch({ callState: 'idle', incoming: null });
    if (announce) release();
  };
  invite.onCancelled(() => clear(true));
  invite.onRejectedBySystem(() => clear(true));
  invite.onAcceptedBySystem((call) => {
    if (currentInvite === invite) currentInvite = null;
    adoptCall(call, invite);
  });
}

function adoptCall(call: VoiceCall, invite?: VoiceInvite) {
  if (currentCall) return;
  currentCall = call;
  const sid = call.sid || invite?.callSid || '';
  const from = call.from || invite?.from || '';
  const lead = leadFrom({ ...(invite?.customParameters ?? {}), ...call.customParameters });
  const connectedAt = Date.now();
  patch({ callState: 'active', incoming: null, call: { sid, from, lead, connectedAt }, muted: false, held: false, reconnecting: false });
  emitCallEvent('agent:call_accepted', sid, from);
  voiceDriver.getAudioRoute().then((route) => patch({ route })).catch(() => {});

  call.onReconnecting(() => patch({ reconnecting: true }));
  call.onReconnected(() => patch({ reconnecting: false }));
  call.onDisconnected(() => {
    if (currentCall !== call) return;
    currentCall = null;
    const { campaign, sessionId } = dialer();
    const durationSec = Math.max(0, Math.round((Date.now() - connectedAt) / 1000));
    const socket = getSocket();
    if (socket.connected) socket.emit('agent:wrap_up', { sessionId });
    const billable = campaign ? durationSec >= campaign.buffer : false;
    const pending: PendingDisposition = {
      callSid: sid,
      from,
      lead,
      durationSec,
      campaignId: campaign?.id ?? null,
      campaignLabel: campaign?.label ?? null,
      billable,
      price: billable && campaign ? campaign.price : null,
      endedAt: Date.now(),
    };
    patch({ callState: 'wrapup', call: null, muted: false, held: false, reconnecting: false, pendingDisposition: pending });
    AsyncStorage.setItem(DISPOSITION_KEY, JSON.stringify(pending)).catch(() => {});
    queryClient.invalidateQueries({ queryKey: ['wallet'] });
    queryClient.invalidateQueries({ queryKey: ['logs'] });
  });
}

export async function acceptCall() {
  const invite = currentInvite;
  if (!invite) return;
  currentInvite = null;
  try {
    adoptCall(await invite.accept(), invite);
  } catch (err) {
    patch({ callState: 'idle', incoming: null });
    release();
    toast.error(`The call could not be connected. ${(err as Error).message ?? ''}`.trim());
  }
}

export async function rejectCall() {
  const invite = currentInvite;
  if (!invite) return;
  currentInvite = null;
  patch({ callState: 'idle', incoming: null });
  await invite.reject().catch(() => {});
  release();
}

export async function hangUp() {
  await currentCall?.disconnect().catch(() => {});
}

export async function toggleMute() {
  if (!currentCall) return;
  const next = !dialer().muted;
  await currentCall.mute(next);
  patch({ muted: next });
}

export async function toggleHold() {
  if (!currentCall) return;
  const next = !dialer().held;
  await currentCall.hold(next);
  patch({ held: next });
}

export async function toggleSpeaker() {
  const next = dialer().route !== 'speaker';
  patch({ route: await voiceDriver.setSpeaker(next) });
}

export async function sendDigits(digits: string) {
  await currentCall?.sendDigits(digits);
}

async function clearPendingDisposition() {
  patch({ pendingDisposition: null });
  await AsyncStorage.removeItem(DISPOSITION_KEY).catch(() => {});
}

/** Saves the call outcome. The server then puts the agent back in the pool. */
export async function submitDisposition(disposition: string) {
  const pending = dialer().pendingDisposition;
  if (!pending) return;
  await api(`/api/voice/logs/${encodeURIComponent(pending.callSid)}`, { method: 'PATCH', body: { disposition } });
  await clearPendingDisposition();
  if (dialer().callState === 'wrapup') patch({ callState: 'idle' });
  queryClient.invalidateQueries({ queryKey: ['logs'] });
  queryClient.invalidateQueries({ queryKey: ['wallet'] });
  queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}

// ── Lifecycle ───────────────────────────────────────────────────────────────

async function restore() {
  await flushPendingOffline();
  const [rawSession, rawPending] = await Promise.all([AsyncStorage.getItem(SESSION_KEY), AsyncStorage.getItem(DISPOSITION_KEY)]).catch(() => [null, null]);
  let stored: StoredSession | null = null;
  try {
    stored = rawSession ? (JSON.parse(rawSession) as StoredSession) : null;
  } catch {
    stored = null;
  }
  if (!stored || stored.uid !== uid) {
    await AsyncStorage.multiRemove([SESSION_KEY, DISPOSITION_KEY]).catch(() => {});
    await restoreLastSetup();
    return;
  }
  let pending: PendingDisposition | null = null;
  try {
    pending = rawPending ? (JSON.parse(rawPending) as PendingDisposition) : null;
  } catch {
    pending = null;
  }
  if (pending && Date.now() - pending.endedAt > WRAP_UP_LIMIT_MS) pending = null;

  patch({
    callState: pending ? 'wrapup' : 'idle',
    campaign: stored.campaign,
    licensedStates: stored.licensedStates,
    sessionId: stored.sessionId,
    wentLiveAt: stored.wentLiveAt,
    pendingDisposition: pending,
  });

  // The app may have been opened by answering from the lock screen.
  try {
    const { calls, invites } = await voiceDriver.existing();
    if (calls[0]) adoptCall(calls[0]);
    else if (invites[0]) adoptInvite(invites[0]);
  } catch {
    // nothing to adopt
  }

  try {
    await whenConnected();
    await resume();
  } catch {
    // offline right now: the connect handler below resumes when the network returns
  }
}

/** Offline start: bring back the last campaign and states so "Tap to go live" works without redoing setup. */
async function restoreLastSetup() {
  try {
    const raw = await AsyncStorage.getItem(LAST_SETUP_KEY);
    const last = raw ? (JSON.parse(raw) as { uid: string; campaign: Campaign; licensedStates: string[] }) : null;
    if (!last || last.uid !== uid || !last.campaign?.id || dialer().callState !== 'offline' || dialer().campaign) return;
    patch({ campaign: last.campaign, licensedStates: Array.isArray(last.licensedStates) ? last.licensedStates : [] });
  } catch {
    // no saved setup
  }
}

/** Call once after sign-in. Safe to call again for the same user. */
export function startVoiceSession(userId: string) {
  if (started && uid === userId) return;
  stopVoiceSession();
  uid = userId;
  started = true;
  const socket = getSocket();

  const onConnect = () => {
    void flushPendingOffline().then(() => resume());
  };
  const onForcedOffline = (data: { reason?: string; message?: string }) => {
    if (currentCall) return;
    void clearPendingDisposition().then(() =>
      goLocalOffline({ code: (data?.reason ?? 'forced_offline').toUpperCase(), message: data?.message ?? 'You were taken offline.' }),
    );
    toast.error(data?.message ?? 'You were taken offline.');
  };
  const onFlagged = (data: { message?: string }) => {
    void goLocalOffline({ code: 'ACCOUNT_FLAGGED', message: data?.message ?? 'Your account has been flagged.' });
    void useAuth.getState().refreshProfile();
  };
  const onFlagLifted = (data: { message?: string }) => {
    void useAuth.getState().refreshProfile();
    toast.success(data?.message ?? 'Your account flag was lifted. You can go live again.');
  };
  const onBalanceExhausted = (data: { message?: string }) => {
    void clearPendingDisposition().then(() =>
      goLocalOffline({ code: 'INSUFFICIENT_BALANCE', message: data?.message ?? 'Your wallet balance is too low to take another call. Add credits to go live.' }),
    );
    queryClient.invalidateQueries({ queryKey: ['wallet'] });
  };
  const onAgentCount = (count: number) => patch({ liveAgents: Number(count) || 0 });

  socket.on('connect', onConnect);
  socket.on('agent:forced_offline', onForcedOffline);
  socket.on('agent:flagged', onFlagged);
  socket.on('agent:flag_lifted', onFlagLifted);
  socket.on('agent:balance_exhausted', onBalanceExhausted);
  socket.on('stats:agent_count', onAgentCount);

  const removeInviteListener = voiceDriver.onInvite(adoptInvite);
  const appState = AppState.addEventListener('change', (next) => {
    if (next === 'active' && !socket.connected) socket.connect();
  });

  cleanups = [
    () => socket.off('connect', onConnect),
    () => socket.off('agent:forced_offline', onForcedOffline),
    () => socket.off('agent:flagged', onFlagged),
    () => socket.off('agent:flag_lifted', onFlagLifted),
    () => socket.off('agent:balance_exhausted', onBalanceExhausted),
    () => socket.off('stats:agent_count', onAgentCount),
    removeInviteListener,
    () => appState.remove(),
  ];

  void restore();
}

/** Drops listeners and local state. Does not tell the server. */
export function stopVoiceSession() {
  if (!started) return;
  cleanups.forEach((fn) => fn());
  cleanups = [];
  stopHeartbeat();
  started = false;
  uid = null;
  currentInvite = null;
  currentCall = null;
  lastToken = null;
}

/** Takes the agent offline first so no call rings a signed-out phone, then drops local state. */
export async function endVoiceSessionForSignOut() {
  if (dialer().callState !== 'offline') await goOffline().catch(() => {});
  stopVoiceSession();
  useDialer.setState({ callState: 'offline', campaign: null, licensedStates: [], notice: null, draft: { campaign: null, states: [], micOk: false } });
}
