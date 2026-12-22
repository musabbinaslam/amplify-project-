import { useCallback, useEffect, useRef, useState } from 'react';

/** Current time, re-read every `ms` while `active` (drives live call timers and countdowns). */
export function useNow(active: boolean, ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [active, ms]);
  return now;
}

/** Pull-to-refresh state that only spins for a refresh the user asked for, not for background polling. */
export function useManualRefresh(...refetchers: (() => Promise<unknown>)[]) {
  const [refreshing, setRefreshing] = useState(false);
  const ref = useRef(refetchers);
  useEffect(() => {
    ref.current = refetchers;
  });
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void Promise.allSettled(ref.current.map((fn) => fn())).then(() => setRefreshing(false));
  }, []);
  return { refreshing, onRefresh };
}
