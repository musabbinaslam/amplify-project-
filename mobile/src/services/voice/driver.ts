import { DEMO } from '@/lib/config';
import { createSimDriver } from './simDriver';
import type { VoiceDriver } from './types';

/**
 * Web build: calls are simulated in sample-data mode and unavailable otherwise.
 * iOS and Android load driver.native.ts instead.
 */
const unsupported: VoiceDriver = {
  supported: false,
  platform: null,
  prepare: async () => ({ microphone: false }),
  register: async () => {
    throw new Error('Calls work in the CallsFlow iPhone and Android apps, not in this web preview.');
  },
  unregister: async () => {},
  onInvite: () => () => {},
  existing: async () => ({ calls: [], invites: [] }),
  getAudioRoute: async () => 'unknown',
  setSpeaker: async () => 'unknown',
};

export const voiceDriver: VoiceDriver = DEMO ? createSimDriver() : unsupported;
