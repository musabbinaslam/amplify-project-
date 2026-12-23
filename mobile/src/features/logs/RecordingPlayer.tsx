import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Pause, Play } from 'lucide-react-native';
import { colors } from '@/theme';
import { T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { DEMO } from '@/lib/config';
import { timer } from '@/lib/format';
import { recordingPlaybackUrl } from '@/lib/recording';
import type { CallLog } from '@/lib/types';
import { useDialer } from '@/store/dialer';
import { sampleToneUri } from './sampleTone';

const BAR_HEIGHTS = [8, 20, 32, 17, 29, 14, 26, 11, 23];
const BARS = 40;

/** The player is released when the screen goes away, so late calls on it can throw. */
const quietly = (fn: () => unknown) => {
  try {
    const out = fn();
    if (out instanceof Promise) out.catch(() => {});
  } catch {
    // player already released
  }
};

type FrameProps = { playing: boolean; busy?: boolean; position: number; duration: number; onToggle: () => void; onSeek?: (seconds: number) => void; note?: string | null };

/** Play button, progress bars and the two times, as in the design. */
function Frame({ playing, busy, position, duration, onToggle, onSeek, note }: FrameProps) {
  const [width, setWidth] = useState(0);
  const done = duration > 0 ? Math.min(1, position / duration) : 0;
  const seekBy = (delta: number) => onSeek?.(Math.max(0, Math.min(duration, position + delta)));
  return (
    <View style={{ gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause recording' : 'Play recording'}
          accessibilityState={{ busy: !!busy, disabled: !!busy }}
          disabled={busy}
          onPress={onToggle}
          style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
        >
          {busy ? <ActivityIndicator color={colors.onGreen} /> : playing ? <Pause size={20} color={colors.onGreen} fill={colors.onGreen} /> : <Play size={20} color={colors.onGreen} fill={colors.onGreen} style={{ marginLeft: 2 }} />}
        </Pressable>
        <View style={{ flex: 1, gap: 6 }}>
          <Pressable
            accessibilityRole="adjustable"
            accessibilityLabel="Recording position"
            accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(position), text: `${timer(position)} of ${timer(duration)}` }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => seekBy(e.nativeEvent.actionName === 'increment' ? 10 : -10)}
            disabled={!onSeek}
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
            onPress={(e) => {
              if (width > 0 && duration > 0) onSeek?.(Math.max(0, Math.min(1, e.nativeEvent.locationX / width)) * duration);
            }}
            style={{ height: 34, flexDirection: 'row', alignItems: 'center', gap: 2 }}
          >
            {Array.from({ length: BARS }, (_, i) => (
              <View key={i} pointerEvents="none" style={{ flex: 1, height: BAR_HEIGHTS[i % BAR_HEIGHTS.length], borderRadius: 2, backgroundColor: (i + 0.5) / BARS <= done ? colors.green : '#4a4a4a' }} />
            ))}
          </Pressable>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T size={13} color={colors.sub} tabular>
              {timer(position)}
            </T>
            <T size={13} color={colors.sub} tabular>
              {timer(duration)}
            </T>
          </View>
        </View>
      </View>
      {note ? (
        <T size={13} color={colors.red} lh={1.4}>
          {note}
        </T>
      ) : null}
    </View>
  );
}

function Live({ url, fallbackDuration }: { url: string; fallbackDuration: number }) {
  const player = useAudioPlayer(url, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const callState = useDialer((s) => s.callState);
  const autoStart = useRef(true);

  const onCall = callState === 'ringing' || callState === 'active';

  // Start as soon as the first audio is ready: the user already tapped play to get here.
  useEffect(() => {
    if (!status.isLoaded || !autoStart.current) return;
    autoStart.current = false;
    if (!onCall) quietly(() => player.play());
  }, [status.isLoaded, onCall, player]);

  // A recording must never talk over a live call.
  useEffect(() => {
    if (onCall) quietly(() => player.pause());
  }, [onCall, player]);

  // Stop when another screen is opened on top of this one.
  useFocusEffect(useCallback(() => () => quietly(() => player.pause()), [player]));

  const duration = Number.isFinite(status.duration) && status.duration > 0 ? status.duration : fallbackDuration;
  const position = Math.max(0, Math.min(duration || Infinity, status.currentTime || 0));
  const ended = status.didJustFinish || (duration > 0 && position >= duration - 0.25 && !status.playing);

  const toggle = async () => {
    if (status.playing) return quietly(() => player.pause());
    if (onCall) return;
    try {
      if (ended) await player.seekTo(0);
      player.play();
    } catch {
      // player released while the tap was in flight
    }
  };

  return (
    <Frame
      playing={status.playing}
      busy={!status.isLoaded && !status.error}
      position={ended && !status.playing ? duration : position}
      duration={duration}
      onToggle={toggle}
      onSeek={status.isLoaded ? (seconds) => quietly(() => player.seekTo(seconds)) : undefined}
      note={status.error ? 'This recording could not be played. Pull down to refresh and try again.' : onCall ? 'Playback is paused while you are on a call.' : null}
    />
  );
}

/**
 * Call recording. Nothing is streamed until the agent taps play; the audio then
 * comes from the backend's recording proxy with the user's token in the URL.
 */
export function RecordingPlayer({ log }: { log: CallLog }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fallbackDuration = Number(log.duration) || 0;

  const start = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      // Play even when the iPhone ring switch is on silent. Left alone during a call so the call's audio setup is not touched.
      const state = useDialer.getState().callState;
      if (state === 'offline' || state === 'idle') await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
      const next = DEMO ? sampleToneUri(fallbackDuration) : await recordingPlaybackUrl(log);
      if (!next) throw new Error('This call has no recording.');
      setUrl(next);
    } catch (err) {
      setError(errorMessage(err, 'The recording could not be loaded. Try again.'));
    } finally {
      setLoading(false);
    }
  };

  if (url) return <Live key={url} url={url} fallbackDuration={fallbackDuration} />;
  return <Frame playing={false} busy={loading} position={0} duration={fallbackDuration} onToggle={start} note={error} />;
}
