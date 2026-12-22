import { Platform } from 'react-native';
import { AudioDevice, Call, CallInvite, Voice } from '@twilio/voice-react-native-sdk';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { DEMO } from '@/lib/config';
import { createSimDriver } from './simDriver';
import type { AudioRoute, VoiceCall, VoiceDriver, VoiceInvite } from './types';

/** Real calling on iOS (CallKit + PushKit) and Android (FCM) through Twilio Voice. */
function createTwilioDriver(): VoiceDriver {
  const voice = new Voice();
  let pushRegistryReady: Promise<void> | null = null;

  const wrapCall = (call: Call): VoiceCall => {
    let ended = false;
    const endListeners: ((error?: Error) => void)[] = [];
    const end = (error?: Error) => {
      if (ended) return;
      ended = true;
      endListeners.forEach((cb) => cb(error));
    };
    call.on(Call.Event.Disconnected, (error?: Error) => end(error));
    call.on(Call.Event.ConnectFailure, (error: Error) => end(error));
    return {
      sid: call.getSid() ?? '',
      from: call.getFrom() ?? '',
      customParameters: { ...(call.getCustomParameters() ?? {}) },
      disconnect: async () => {
        await call.disconnect();
      },
      mute: async (muted) => {
        await call.mute(muted);
      },
      hold: async (held) => {
        await call.hold(held);
      },
      sendDigits: async (digits) => {
        await call.sendDigits(digits);
      },
      onDisconnected: (cb) => {
        if (ended) cb();
        else endListeners.push(cb);
      },
      onReconnecting: (cb) => {
        call.on(Call.Event.Reconnecting, () => cb());
      },
      onReconnected: (cb) => {
        call.on(Call.Event.Reconnected, () => cb());
      },
    };
  };

  const wrapInvite = (invite: CallInvite): VoiceInvite => ({
    callSid: invite.getCallSid(),
    from: invite.getFrom(),
    customParameters: { ...(invite.getCustomParameters() ?? {}) },
    accept: async () => wrapCall(await invite.accept()),
    reject: async () => {
      await invite.reject();
    },
    onCancelled: (cb) => {
      invite.on(CallInvite.Event.Cancelled, () => cb());
    },
    onAcceptedBySystem: (cb) => {
      invite.on(CallInvite.Event.Accepted, (call: Call) => cb(wrapCall(call)));
    },
    onRejectedBySystem: (cb) => {
      invite.on(CallInvite.Event.Rejected, () => cb());
    },
  });

  const routeOf = (device: AudioDevice | undefined | null): AudioRoute => {
    if (!device) return 'unknown';
    if (device.type === AudioDevice.Type.Speaker) return 'speaker';
    if (device.type === AudioDevice.Type.Earpiece) return 'earpiece';
    if (device.type === AudioDevice.Type.Bluetooth) return 'bluetooth';
    return 'unknown';
  };

  const ensurePushRegistry = () => {
    // iOS must set up PushKit before a VoIP push can be delivered to the app.
    if (Platform.OS !== 'ios') return Promise.resolve();
    if (!pushRegistryReady) pushRegistryReady = voice.initializePushRegistry().catch(() => undefined);
    return pushRegistryReady;
  };
  void ensurePushRegistry();

  return {
    supported: true,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    prepare: async () => {
      await ensurePushRegistry();
      const permission = await requestRecordingPermissionsAsync();
      return { microphone: permission.granted };
    },
    register: async (token) => {
      await ensurePushRegistry();
      await voice.register(token);
    },
    unregister: async (token) => {
      await voice.unregister(token);
    },
    onInvite: (cb) => {
      const listener = (invite: CallInvite) => cb(wrapInvite(invite));
      voice.on(Voice.Event.CallInvite, listener);
      return () => {
        voice.off(Voice.Event.CallInvite, listener);
      };
    },
    existing: async () => {
      const [calls, invites] = await Promise.all([voice.getCalls(), voice.getCallInvites()]);
      return { calls: [...calls.values()].map(wrapCall), invites: [...invites.values()].map(wrapInvite) };
    },
    getAudioRoute: async () => routeOf((await voice.getAudioDevices()).selectedDevice),
    setSpeaker: async (on) => {
      const { audioDevices, selectedDevice } = await voice.getAudioDevices();
      const wanted = on
        ? audioDevices.find((d) => d.type === AudioDevice.Type.Speaker)
        : audioDevices.find((d) => d.type === AudioDevice.Type.Bluetooth) ?? audioDevices.find((d) => d.type === AudioDevice.Type.Earpiece);
      if (!wanted) return routeOf(selectedDevice);
      await wanted.select();
      return routeOf(wanted);
    },
  };
}

export const voiceDriver: VoiceDriver = DEMO ? createSimDriver() : createTwilioDriver();
