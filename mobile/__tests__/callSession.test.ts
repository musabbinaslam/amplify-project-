/**
 * The calling session against a scripted server and a scripted phone:
 * checks the app speaks the same socket protocol as the backend
 * (backend/src/sockets/callSockets.js) and never strands the agent in a wrong state.
 */
import type { VoiceCall, VoiceInvite } from '@/services/voice/types';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));
jest.mock('@/store/auth', () => ({ useAuth: { getState: () => ({ profile: { agencyId: null }, refreshProfile: jest.fn() }) } }));
jest.mock('@/store/toast', () => ({ toast: { error: jest.fn(), success: jest.fn(), info: jest.fn() } }));
jest.mock('@/lib/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));

const mockApi = jest.fn();
jest.mock('@/lib/api', () => {
  class ApiError extends Error {
    status: number;
    code?: string;
    constructor(message: string, status: number, code?: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  return { api: (...args: unknown[]) => mockApi(...args), ApiError };
});

type Listener = (payload?: any) => void;
const mockServer = {
  listeners: new Map<string, Set<Listener>>(),
  sent: [] as { event: string; payload: any }[],
  /** What the scripted server answers to each event the app emits. */
  replies: {} as Record<string, (payload: any) => [string, any] | null>,
  connected: true,
  push(event: string, payload?: any) {
    [...(this.listeners.get(event) ?? [])].forEach((cb) => cb(payload));
  },
};
jest.mock('@/services/socket', () => {
  const socket = {
    get connected() {
      return mockServer.connected;
    },
    on: (event: string, cb: Listener) => {
      if (!mockServer.listeners.has(event)) mockServer.listeners.set(event, new Set());
      mockServer.listeners.get(event)!.add(cb);
      return socket;
    },
    off: (event: string, cb?: Listener) => {
      if (cb) mockServer.listeners.get(event)?.delete(cb);
      else mockServer.listeners.delete(event);
      return socket;
    },
    once: (event: string, cb: Listener) => {
      const wrapped: Listener = (p) => {
        socket.off(event, wrapped);
        cb(p);
      };
      return socket.on(event, wrapped);
    },
    emit: (event: string, payload?: any) => {
      mockServer.sent.push({ event, payload });
      const reply = mockServer.replies[event]?.(payload);
      if (reply) setTimeout(() => mockServer.push(reply[0], reply[1]), 0);
      return socket;
    },
    connect: () => socket,
    disconnect: () => socket,
  };
  return {
    getSocket: () => socket,
    whenConnected: async () => {
      if (mockServer.connected) return socket;
      throw new Error('Could not reach the CallsFlow server. Check your connection and try again.');
    },
    waitForEvent: (events: string[], timeoutMs: number) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('The server did not answer in time.')), timeoutMs);
        const handlers = events.map((event) => {
          const cb: Listener = (payload) => {
            clearTimeout(timer);
            events.forEach((e, i) => socket.off(e, handlers[i]));
            resolve({ event, payload });
          };
          socket.on(event, cb);
          return cb;
        });
      }),
  };
});

const mockPhone = {
  supported: true,
  microphone: true,
  registered: [] as string[],
  inviteListener: null as null | ((invite: VoiceInvite) => void),
  registerError: null as Error | null,
};
jest.mock('@/services/voice/driver', () => ({
  voiceDriver: {
    get supported() {
      return mockPhone.supported;
    },
    platform: 'ios',
    prepare: async () => ({ microphone: mockPhone.microphone }),
    register: async (token: string) => {
      if (mockPhone.registerError) throw mockPhone.registerError;
      mockPhone.registered.push(token);
    },
    unregister: async () => {},
    onInvite: (cb: (invite: VoiceInvite) => void) => {
      mockPhone.inviteListener = cb;
      return () => {
        mockPhone.inviteListener = null;
      };
    },
    existing: async () => ({ calls: [], invites: [] }),
    getAudioRoute: async () => 'earpiece',
    setSpeaker: async (on: boolean) => (on ? 'speaker' : 'earpiece'),
  },
}));

import { useDialer } from '@/store/dialer';
import * as session from '@/services/voice/session';

const campaign = { id: 'fe_inbounds', label: 'FE Inbounds', price: 25, buffer: 10 };
const state = () => useDialer.getState();
const sentEvents = () => mockServer.sent.map((s) => s.event);
const flush = () => new Promise((r) => setTimeout(r, 5));

function makeCall(sid: string) {
  const listeners: ((e?: Error) => void)[] = [];
  const call: VoiceCall & { end: () => void } = {
    sid,
    from: '+12145550148',
    customParameters: { lead_state: 'TX' },
    disconnect: async () => call.end(),
    mute: jest.fn(async () => {}),
    hold: jest.fn(async () => {}),
    sendDigits: jest.fn(async () => {}),
    onDisconnected: (cb) => void listeners.push(cb),
    onReconnecting: () => {},
    onReconnected: () => {},
    end: () => listeners.splice(0).forEach((cb) => cb()),
  };
  return call;
}

function makeInvite(sid: string) {
  const call = makeCall(sid);
  const hooks: { cancelled?: () => void } = {};
  const invite: VoiceInvite & { cancel: () => void; call: typeof call; rejected: boolean } = {
    callSid: sid,
    from: '+12145550148',
    customParameters: { lead_state: 'TX' },
    rejected: false,
    call,
    accept: async () => call,
    reject: async () => {
      invite.rejected = true;
    },
    onCancelled: (cb) => {
      hooks.cancelled = cb;
    },
    onAcceptedBySystem: () => {},
    onRejectedBySystem: () => {},
    cancel: () => hooks.cancelled?.(),
  };
  return invite;
}

beforeEach(async () => {
  session.stopVoiceSession();
  useDialer.setState({ callState: 'offline', campaign: null, licensedStates: [], sessionId: null, notice: null, incoming: null, call: null, pendingDisposition: null });
  mockServer.sent = [];
  mockServer.connected = true;
  mockServer.listeners.clear();
  mockServer.replies = {
    'agent:go_live': (p) => ['agent:live_pending', { status: 'PENDING', sessionId: p.sessionId }],
    'agent:pool_ready': () => ['agent:live_confirmed', { status: 'AVAILABLE', pushPresenceExpiresAt: Date.now() + 3600_000 }],
    'agent:resume': () => ['agent:resumed', { status: 'AVAILABLE' }],
  };
  Object.assign(mockPhone, { supported: true, microphone: true, registered: [], registerError: null });
  mockApi.mockReset();
  mockApi.mockImplementation(async (path: string) => (path === '/api/voice/token' ? { token: 'tok_1', identity: 'u1' } : { success: true }));
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  await AsyncStorage.clear();
  session.startVoiceSession('u1');
  await flush();
});

afterAll(() => session.stopVoiceSession());

async function live() {
  await session.goLive(campaign, ['TX', 'FL']);
  expect(state().callState).toBe('idle');
}

describe('going live', () => {
  it('follows the server handshake and asks for a push-capable mobile session', async () => {
    await live();
    expect(sentEvents().slice(0, 2)).toEqual(['agent:go_live', 'agent:pool_ready']);
    expect(mockServer.sent[0].payload).toMatchObject({ campaign: 'fe_inbounds', agentId: 'u1', licensedStates: ['TX', 'FL'], client: 'mobile', presence: 'push' });
    expect(mockServer.sent[0].payload.sessionId).toMatch(/^u1:/);
    expect(mockApi).toHaveBeenCalledWith('/api/voice/token', expect.objectContaining({ method: 'POST', body: expect.objectContaining({ campaign: 'fe_inbounds', platform: 'ios' }) }));
    expect(mockPhone.registered).toEqual(['tok_1']);
    expect(state().sessionId).toBe(mockServer.sent[0].payload.sessionId);
  });

  it('stays offline with the server reason when the server refuses', async () => {
    mockServer.replies['agent:go_live'] = () => ['agent:go_live_error', { code: 'INSUFFICIENT_BALANCE', message: 'Add credits to go live.' }];
    await expect(session.goLive(campaign, ['TX'])).rejects.toMatchObject({ code: 'INSUFFICIENT_BALANCE' });
    expect(state().callState).toBe('offline');
    expect(state().notice).toEqual({ code: 'INSUFFICIENT_BALANCE', message: 'Add credits to go live.' });
    expect(mockPhone.registered).toEqual([]);
  });

  it('does not contact the server without microphone access', async () => {
    mockPhone.microphone = false;
    await expect(session.goLive(campaign, ['TX'])).rejects.toMatchObject({ code: 'MIC_DENIED' });
    expect(sentEvents()).not.toContain('agent:go_live');
    expect(state().callState).toBe('offline');
  });

  it('stays offline when the phone cannot register for calls', async () => {
    mockPhone.registerError = new Error('push token missing');
    await expect(session.goLive(campaign, ['TX'])).rejects.toMatchObject({ code: 'REGISTER_FAILED' });
    expect(state().callState).toBe('offline');
    expect(sentEvents()).not.toContain('agent:pool_ready');
  });
});

describe('reopening the app while offline', () => {
  it('remembers the last campaign and states for the same account only', async () => {
    await live();
    await session.goOffline();
    session.stopVoiceSession();
    useDialer.setState({ campaign: null, licensedStates: [] });

    session.startVoiceSession('someone-else');
    await flush();
    expect(state().campaign).toBeNull();

    session.stopVoiceSession();
    session.startVoiceSession('u1');
    await flush();
    expect(state().callState).toBe('offline');
    expect(state().campaign).toMatchObject({ id: 'fe_inbounds' });
    expect(state().licensedStates).toEqual(['TX', 'FL']);
  });
});

describe('a call', () => {
  it('rings, connects, wraps up and returns to the pool after the outcome is saved', async () => {
    await live();
    const invite = makeInvite('CA111');
    mockPhone.inviteListener!(invite);
    expect(state().callState).toBe('ringing');
    expect(state().incoming).toMatchObject({ callSid: 'CA111', from: '+12145550148' });
    expect(mockServer.sent.at(-1)).toMatchObject({ event: 'agent:call_incoming', payload: { agentId: 'u1', callSid: 'CA111', campaignId: 'fe_inbounds' } });

    await session.acceptCall();
    expect(state().callState).toBe('active');
    expect(mockServer.sent.at(-1)).toMatchObject({ event: 'agent:call_accepted', payload: { callSid: 'CA111', sessionId: state().sessionId } });

    await session.toggleMute();
    expect(invite.call.mute).toHaveBeenCalledWith(true);
    expect(state().muted).toBe(true);

    await session.hangUp();
    expect(state().callState).toBe('wrapup');
    expect(mockServer.sent.at(-1)).toMatchObject({ event: 'agent:wrap_up', payload: { sessionId: state().sessionId } });
    expect(state().pendingDisposition).toMatchObject({ callSid: 'CA111', campaignId: 'fe_inbounds' });

    await session.submitDisposition('policy_closed');
    expect(mockApi).toHaveBeenCalledWith('/api/voice/logs/CA111', { method: 'PATCH', body: { disposition: 'policy_closed' } });
    expect(state().callState).toBe('idle');
    expect(state().pendingDisposition).toBeNull();
  });

  it('keeps the agent in wrap-up when saving the outcome fails, so it can be retried', async () => {
    await live();
    mockPhone.inviteListener!(makeInvite('CA222'));
    await session.acceptCall();
    await session.hangUp();
    mockApi.mockRejectedValueOnce(new Error('Network request failed'));
    await expect(session.submitDisposition('busy')).rejects.toThrow('Network request failed');
    expect(state().callState).toBe('wrapup');
    expect(state().pendingDisposition).not.toBeNull();
  });

  it('returns to listening and tells the server when the caller hangs up while ringing', async () => {
    await live();
    const invite = makeInvite('CA333');
    mockPhone.inviteListener!(invite);
    invite.cancel();
    expect(state().callState).toBe('idle');
    expect(state().incoming).toBeNull();
    expect(mockServer.sent.at(-1)).toMatchObject({ event: 'agent:release', payload: { sessionId: state().sessionId } });
  });

  it('declines and releases the reservation', async () => {
    await live();
    const invite = makeInvite('CA444');
    mockPhone.inviteListener!(invite);
    await session.rejectCall();
    expect(invite.rejected).toBe(true);
    expect(state().callState).toBe('idle');
    expect(sentEvents()).toContain('agent:release');
  });

  it('refuses a second call while one is waiting for its outcome, and any call while offline', async () => {
    const early = makeInvite('CA000');
    mockPhone.inviteListener!(early);
    expect(early.rejected).toBe(true);
    expect(state().callState).toBe('offline');

    await live();
    mockPhone.inviteListener!(makeInvite('CA555'));
    await session.acceptCall();
    await session.hangUp();
    const second = makeInvite('CA556');
    mockPhone.inviteListener!(second);
    expect(second.rejected).toBe(true);
    expect(state().callState).toBe('wrapup');
  });
});

describe('server-initiated changes', () => {
  it('goes offline with the reason when the server forces it', async () => {
    await live();
    mockServer.push('agent:forced_offline', { reason: 'missed_call', message: 'You missed a call, so you were taken offline.' });
    await flush();
    expect(state().callState).toBe('offline');
    expect(state().notice?.message).toBe('You missed a call, so you were taken offline.');
  });

  it('never drops a live call because of a forced-offline message', async () => {
    await live();
    mockPhone.inviteListener!(makeInvite('CA777'));
    await session.acceptCall();
    mockServer.push('agent:forced_offline', { reason: 'push_presence_expired' });
    await flush();
    expect(state().callState).toBe('active');
  });

  it('goes offline when the wallet runs out', async () => {
    await live();
    mockServer.push('agent:balance_exhausted', {});
    await flush();
    expect(state().callState).toBe('offline');
    expect(state().notice?.code).toBe('INSUFFICIENT_BALANCE');
  });

  it('tells the server when the agent goes offline, and not during a call', async () => {
    await live();
    mockPhone.inviteListener!(makeInvite('CA888'));
    await session.acceptCall();
    await session.goOffline();
    expect(state().callState).toBe('active');
    expect(sentEvents()).not.toContain('agent:go_offline');
    await session.hangUp();
    await session.goOffline();
    expect(mockServer.sent.at(-1)).toMatchObject({ event: 'agent:go_offline', payload: { agentId: 'u1' } });
    expect(state().callState).toBe('offline');
  });
});

describe('going offline without a connection', () => {
  it('sends go_offline once on reconnect', async () => {
    await live();
    const sessionId = state().sessionId;
    mockServer.connected = false;
    await session.goOffline();
    expect(state().callState).toBe('offline');
    expect(sentEvents()).not.toContain('agent:go_offline');

    mockServer.sent = [];
    mockServer.connected = true;
    mockServer.push('connect');
    await flush();
    expect(mockServer.sent.filter((s) => s.event === 'agent:go_offline')).toEqual([
      { event: 'agent:go_offline', payload: { agentId: 'u1', sessionId } },
    ]);

    mockServer.push('connect');
    await flush();
    expect(mockServer.sent.filter((s) => s.event === 'agent:go_offline')).toHaveLength(1);
  });

  it('discards the pending record when going live again', async () => {
    await live();
    mockServer.connected = false;
    await session.goOffline();
    expect(sentEvents()).not.toContain('agent:go_offline');

    mockServer.sent = [];
    mockServer.connected = true;
    await live();
    expect(sentEvents()).not.toContain('agent:go_offline');
    expect(sentEvents()).toContain('agent:go_live');

    mockServer.push('connect');
    await flush();
    expect(sentEvents()).not.toContain('agent:go_offline');
  });

  it('does not send a pending go_offline for a different uid', async () => {
    await live();
    const sessionId = state().sessionId;
    mockServer.connected = false;
    await session.goOffline();

    mockServer.sent = [];
    session.stopVoiceSession();
    mockServer.connected = true;
    session.startVoiceSession('u2');
    await flush();
    expect(sentEvents()).not.toContain('agent:go_offline');

    session.stopVoiceSession();
    session.startVoiceSession('u1');
    await flush();
    expect(mockServer.sent).toContainEqual({ event: 'agent:go_offline', payload: { agentId: 'u1', sessionId } });
  });
});
