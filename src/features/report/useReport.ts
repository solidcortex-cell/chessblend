import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameFilter, PlayerAccount } from '../../types';
import { classifyArchetype } from '../../lib/archetypes';
import { buildScoutData, estimateFromFilteredGames } from '../../lib/scout';

const REFRESH_MS = 6000;

/** Follow a value, but at most once every few seconds. Reports are costly to rebuild. */
function useThrottled<T>(value: T, ms: number): T {
  const [shown, setShown] = useState(value);
  const last = useRef(Date.now());
  useEffect(() => {
    const wait = Math.max(0, last.current + ms - Date.now());
    const timer = window.setTimeout(() => {
      last.current = Date.now();
      setShown(value);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return shown;
}

export function useReport(account: PlayerAccount, filter: GameFilter) {
  const steady = useThrottled(account, REFRESH_MS);
  return useMemo(() => {
    const scout = buildScoutData(steady, filter);
    const hasGames = scout.sample.games > 0;
    return { account: steady, scout, elo: estimateFromFilteredGames(steady, filter), archetype: hasGames ? classifyArchetype(scout) : null };
  }, [steady, filter]);
}

export type Report = ReturnType<typeof useReport>;
