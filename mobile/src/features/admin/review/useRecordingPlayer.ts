import { useCallback, useEffect, useRef, useState } from 'react';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { toast } from '@/store/toast';

export type RecordingPlayer = {
  /** Key of the clip that is loaded (playing or paused), or null. */
  activeKey: string | null;
  playing: boolean;
  loading: boolean;
  /** Seconds. */
  position: number;
  length: number;
  /** Plays `key`, pausing whatever else was playing. Tapping the active clip toggles pause. */
  toggle: (key: string, resolveUrl: () => Promise<string | null>) => void;
  stop: () => void;
};

const LOAD_TIMEOUT_MS = 12_000;

/**
 * One audio player per screen, so only one recording can play at a time.
 * `resolveUrl` runs on tap because playback URLs carry a short-lived token.
 */
export function useRecordingPlayer(): RecordingPlayer {
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const request = useRef(0);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    if (loadTimer.current) clearTimeout(loadTimer.current);
    loadTimer.current = null;
  };

  const stop = useCallback(() => {
    request.current += 1;
    clearTimer();
    try {
      player.pause();
    } catch {
      // The player is already released when the screen unmounts.
    }
    setActiveKey(null);
    setResolving(false);
  }, [player]);

  // Rewind when a clip ends so the same button plays it again.
  useEffect(() => {
    if (!status.didJustFinish) return;
    try {
      player.pause();
      void player.seekTo(0);
    } catch {
      // Player gone: nothing to rewind.
    }
  }, [status.didJustFinish, player]);

  useEffect(() => {
    if (status.isLoaded) clearTimer();
  }, [status.isLoaded]);

  useEffect(() => clearTimer, []);

  const toggle = useCallback(
    (key: string, resolveUrl: () => Promise<string | null>) => {
      if (key === activeKey && !resolving) {
        try {
          if (status.playing) player.pause();
          else player.play();
        } catch {
          toast.error('Could not play this recording.');
        }
        return;
      }
      const mine = ++request.current;
      clearTimer();
      try {
        player.pause();
      } catch {
        // Nothing was loaded yet.
      }
      setActiveKey(key);
      setResolving(true);
      (async () => {
        try {
          const url = await resolveUrl();
          if (mine !== request.current) return;
          if (!url) throw new Error('No recording');
          // Admins review with the ringer off as often as not.
          await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
          player.replace({ uri: url });
          player.play();
          setResolving(false);
          loadTimer.current = setTimeout(() => {
            if (mine !== request.current || player.isLoaded) return;
            toast.error('This recording did not load. Try again.');
            stop();
          }, LOAD_TIMEOUT_MS);
        } catch {
          if (mine !== request.current) return;
          toast.error('Could not play this recording.');
          stop();
        }
      })();
    },
    [activeKey, resolving, status.playing, player, stop],
  );

  const loaded = activeKey !== null && !resolving && status.isLoaded;
  return {
    activeKey,
    playing: loaded && status.playing,
    loading: activeKey !== null && (resolving || !status.isLoaded || status.isBuffering),
    position: loaded ? status.currentTime || 0 : 0,
    length: loaded ? status.duration || 0 : 0,
    toggle,
    stop,
  };
}
