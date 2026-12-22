import type { AudioRoute, VoiceCall, VoiceDriver, VoiceInvite } from './types';

const CALLERS = [
  { from: '+12145550148', params: { lead_name: 'Margaret Ellis', lead_state: 'TX', lead_age: '67' } },
  { from: '+13055550172', params: { lead_name: 'Robert Hayes', lead_state: 'FL', lead_age: '71' } },
  { from: '+14045550119', params: { lead_name: 'Denise Carter', lead_state: 'GA', lead_age: '63' } },
];

/** Pretend calls for sample-data mode: one rings a few seconds after going live. */
export function createSimDriver(): VoiceDriver {
  let onInvite: ((invite: VoiceInvite) => void) | null = null;
  let registered = false;
  let ringTimer: ReturnType<typeof setTimeout> | null = null;
  let route: AudioRoute = 'earpiece';
  let n = 0;

  const makeCall = (sid: string, from: string, params: Record<string, string>): VoiceCall => {
    let ended = false;
    const listeners: ((error?: Error) => void)[] = [];
    return {
      sid,
      from,
      customParameters: params,
      disconnect: async () => {
        if (ended) return;
        ended = true;
        listeners.forEach((cb) => cb());
        scheduleRing(20_000);
      },
      mute: async () => {},
      hold: async () => {},
      sendDigits: async () => {},
      onDisconnected: (cb) => listeners.push(cb),
      onReconnecting: () => {},
      onReconnected: () => {},
    };
  };

  const scheduleRing = (delay: number) => {
    if (ringTimer) clearTimeout(ringTimer);
    ringTimer = setTimeout(() => {
      if (!registered || !onInvite) return;
      const caller = CALLERS[n++ % CALLERS.length];
      const sid = `CAdemo${Date.now().toString(16)}`;
      let settled = false;
      const cancelled: (() => void)[] = [];
      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        cancelled.forEach((cb) => cb());
        scheduleRing(25_000);
      }, 20_000);
      onInvite({
        callSid: sid,
        from: caller.from,
        customParameters: caller.params,
        accept: async () => {
          settled = true;
          clearTimeout(timeout);
          return makeCall(sid, caller.from, caller.params);
        },
        reject: async () => {
          settled = true;
          clearTimeout(timeout);
          scheduleRing(25_000);
        },
        onCancelled: (cb) => cancelled.push(cb),
        onAcceptedBySystem: () => {},
        onRejectedBySystem: () => {},
      });
    }, delay);
  };

  return {
    supported: true,
    platform: null,
    prepare: async () => ({ microphone: true }),
    register: async () => {
      registered = true;
      scheduleRing(4000);
    },
    unregister: async () => {
      registered = false;
      if (ringTimer) clearTimeout(ringTimer);
    },
    onInvite: (cb) => {
      onInvite = cb;
      return () => {
        if (onInvite === cb) onInvite = null;
      };
    },
    existing: async () => ({ calls: [], invites: [] }),
    getAudioRoute: async () => route,
    setSpeaker: async (on) => (route = on ? 'speaker' : 'earpiece'),
  };
}
