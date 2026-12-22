import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useQuery } from '@tanstack/react-query';
import { Pause, Play, RotateCcw, RotateCw } from 'lucide-react-native';
import { colors } from '@/theme';
import { Banner, Progress, Sheet, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { clock } from '@/lib/format';
import { recordingPlaybackUrl, recordingSidOf } from '@/lib/recording';

export type Recordable = { recordingSid?: string | null; recordingUrl?: string | null };

export const hasRecording = (row: Recordable | null | undefined) => Boolean(recordingSidOf(row));

/** Plays a call recording through the backend's authenticated stream. Mount it only while it is visible. */
export function RecordingPlayer({ row }: { row: Recordable }) {
  const sid = recordingSidOf(row);
  const [failed, setFailed] = useState<string | null>(null);
  // The link carries a short-lived sign-in token, so it is fetched fresh every time and never cached.
  const link = useQuery({ queryKey: ['admin', 'recording-link', sid], queryFn: () => recordingPlaybackUrl(row), enabled: Boolean(sid), staleTime: 0, gcTime: 0, retry: false });
  const uri = link.data ?? null;
  const linkError = !sid || link.data === null ? 'This call has no recording.' : link.isError ? errorMessage(link.error, 'Could not open the recording.') : null;

  useEffect(() => {
    // Recordings should be audible with the ringer switch off.
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  const player = useAudioPlayer(uri ? { uri } : null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const error = linkError ?? failed ?? (status.error ? 'The recording could not be played. It may have expired or still be processing.' : null);
  const ready = Boolean(uri) && status.isLoaded;
  const total = status.duration || 0;
  const at = Math.min(status.currentTime || 0, total || Infinity);

  const guard = (fn: () => void) => () => {
    try {
      fn();
    } catch {
      setFailed('The recording could not be played.');
    }
  };

  const toggle = guard(() => {
    if (status.playing) return player.pause();
    if (total && at >= total - 0.3) void player.seekTo(0);
    player.play();
  });
  const skip = (by: number) => guard(() => void player.seekTo(Math.max(0, Math.min(total || 0, at + by))));

  if (error) return <Banner tone="red" text={error} />;

  return (
    <View style={{ gap: 12, padding: 14, borderRadius: 16, backgroundColor: colors.card2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
        <SkipButton label="Back 15 seconds" disabled={!ready} onPress={skip(-15)} icon={<RotateCcw size={22} color={colors.text} />} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={status.playing ? 'Pause recording' : 'Play recording'}
          accessibilityState={{ disabled: !ready, busy: !ready }}
          disabled={!ready}
          onPress={toggle}
          style={({ pressed }) => ({ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center', opacity: !ready ? 0.5 : pressed ? 0.8 : 1 })}
        >
          {!ready ? <ActivityIndicator color={colors.onGreen} /> : status.playing ? <Pause size={26} color={colors.onGreen} /> : <Play size={26} color={colors.onGreen} />}
        </Pressable>
        <SkipButton label="Forward 15 seconds" disabled={!ready} onPress={skip(15)} icon={<RotateCw size={22} color={colors.text} />} />
      </View>
      <Progress pct={total ? (at / total) * 100 : 0} height={6} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T size={13} color={colors.sub} tabular>
          {ready ? clock(at) : 'Loading recording…'}
        </T>
        <T size={13} color={colors.sub} tabular>
          {total ? clock(total) : ''}
        </T>
      </View>
    </View>
  );
}

function SkipButton({ label, onPress, disabled, icon }: { label: string; onPress: () => void; disabled: boolean; icon: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : pressed ? 0.7 : 1 })}>
      {icon}
    </Pressable>
  );
}

/** Bottom sheet with a recording player. Pass null to hide it. */
export function RecordingSheet({ row, title = 'Call recording', onClose }: { row: Recordable | null; title?: string; onClose: () => void }) {
  return (
    <Sheet visible={Boolean(row)} onClose={onClose} title={title} scroll={false}>
      {row ? <RecordingPlayer row={row} /> : null}
    </Sheet>
  );
}
