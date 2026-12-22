/**
 * The app talks to calling through this small interface so the real Twilio
 * driver (iOS/Android) and the simulated one (sample-data mode, web preview)
 * are interchangeable.
 */
export type AudioRoute = 'earpiece' | 'speaker' | 'bluetooth' | 'unknown';

export interface VoiceCall {
  /** Twilio CallSid of the agent's leg. */
  sid: string;
  from: string;
  customParameters: Record<string, string>;
  disconnect(): Promise<void>;
  mute(muted: boolean): Promise<void>;
  hold(held: boolean): Promise<void>;
  sendDigits(digits: string): Promise<void>;
  /** Fires once when the call ends for any reason. */
  onDisconnected(cb: (error?: Error) => void): void;
  onReconnecting(cb: () => void): void;
  onReconnected(cb: () => void): void;
}

export interface VoiceInvite {
  callSid: string;
  from: string;
  customParameters: Record<string, string>;
  accept(): Promise<VoiceCall>;
  reject(): Promise<void>;
  /** Caller hung up or the ring timed out before an answer. */
  onCancelled(cb: () => void): void;
  /** Answered from the system call screen (CallKit / Android notification). */
  onAcceptedBySystem(cb: (call: VoiceCall) => void): void;
  /** Declined from the system call screen. */
  onRejectedBySystem(cb: () => void): void;
}

export interface VoiceDriver {
  /** False where real calling cannot work (web without sample-data mode). */
  readonly supported: boolean;
  /** Platform sent to POST /api/voice/token so the token carries the push credential. */
  readonly platform: 'ios' | 'android' | null;
  /** Ask for the microphone and get the device ready to receive calls. */
  prepare(): Promise<{ microphone: boolean }>;
  register(token: string): Promise<void>;
  unregister(token: string): Promise<void>;
  onInvite(cb: (invite: VoiceInvite) => void): () => void;
  /** Calls and invites that already exist (app opened from the system call screen). */
  existing(): Promise<{ calls: VoiceCall[]; invites: VoiceInvite[] }>;
  getAudioRoute(): Promise<AudioRoute>;
  /** Returns the route now in effect. */
  setSpeaker(on: boolean): Promise<AudioRoute>;
}
