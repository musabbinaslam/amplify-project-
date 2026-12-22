import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { RecordingPresets, getRecordingPermissionsAsync, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { DEMO } from '@/lib/config';

export type MicPermission = 'unknown' | 'granted' | 'denied';

const SIMULATED = DEMO || Platform.OS === 'web';

/**
 * Live microphone level (0–100) for the go-live mic test. Nothing is saved:
 * the recorder only runs to read the input level and is stopped on unmount.
 */
export function useMicLevel() {
  const recorder = useAudioRecorder({ ...RecordingPresets.LOW_QUALITY, isMeteringEnabled: true });
  const state = useAudioRecorderState(recorder, 100);
  const [permission, setPermission] = useState<MicPermission>(SIMULATED ? 'granted' : 'unknown');
  const [simLevel, setSimLevel] = useState(0);
  const [heard, setHeard] = useState(false);

  useEffect(() => {
    if (SIMULATED) {
      const id = setInterval(() => setSimLevel(Math.round(28 + Math.random() * 52)), 160);
      return () => clearInterval(id);
    }
    let active = true;
    (async () => {
      const current = await getRecordingPermissionsAsync();
      const result = current.granted ? current : await requestRecordingPermissionsAsync();
      if (!active) return;
      setPermission(result.granted ? 'granted' : 'denied');
      if (!result.granted) return;
      try {
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
      } catch {
        // The meter stays flat; the permission row still tells the user the mic is allowed.
      }
    })();
    return () => {
      active = false;
      recorder.stop().catch(() => {});
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Metering is dBFS (about -60 quiet … 0 loud).
  const metered = typeof state.metering === 'number' ? Math.max(0, Math.min(100, Math.round(((state.metering + 60) / 60) * 100))) : 0;
  const level = SIMULATED ? simLevel : metered;

  // Latches once the user has been heard, so a pause in speech doesn't flip it back.
  if (level >= 25 && !heard) setHeard(true);

  const retry = async () => {
    const result = await requestRecordingPermissionsAsync();
    setPermission(result.granted ? 'granted' : 'denied');
  };

  return { level, permission, retry, heard };
}
