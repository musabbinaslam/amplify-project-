import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEMO } from '@/lib/config';
import type { Profile } from '@/lib/types';

export type AppMode = 'agent' | 'admin';
const KEY = 'callsflow:app-mode';

/**
 * Admins can use both apps. This remembers which one they were last in.
 * `null` means "no choice made yet": admins open the admin app, everyone else the agent app.
 */
export const useAppMode = create<{ mode: AppMode | null; loaded: boolean; load: () => Promise<void>; setMode: (mode: AppMode) => void }>((set) => ({
  mode: null,
  loaded: false,
  load: async () => {
    const saved = await AsyncStorage.getItem(KEY).catch(() => null);
    set({ mode: saved === 'agent' || saved === 'admin' ? saved : null, loaded: true });
  },
  setMode: (mode) => {
    set({ mode });
    AsyncStorage.setItem(KEY, mode).catch(() => {});
  },
}));

/** Which app an account should open in. The sample-data build opens the agent app first. */
export function resolveMode(profile: Profile | null, chosen: AppMode | null): AppMode {
  if (profile?.role !== 'admin') return 'agent';
  return chosen ?? (DEMO ? 'agent' : 'admin');
}
