import { useCallback, useRef, useState, type RefObject } from 'react';
import type { GameAnalysis, PlayerAccount } from '../types';
import { analysisMatches, analyzeGame } from '../lib/analysis';
import { getStockfish } from '../lib/engine';
import type { Toast } from './useToasts';

export interface AnalysisState {
  running: boolean;
  paused: boolean;
  done: number;
  total: number;
  current: string;
  lastError: string | null;
  depth: number;
}

interface Job {
  accountId: string;
  recordId: string;
}

const MAX_ERRORS_IN_A_ROW = 3;
const IDLE: AnalysisState = { running: false, paused: false, done: 0, total: 0, current: '', lastError: null, depth: 8 };

function jobsFor(accounts: PlayerAccount[], depth: number): Job[] {
  return accounts.flatMap((account) =>
    account.games
      .filter((game) => !analysisMatches(game.analysis, depth))
      .map((game) => ({ accountId: account.id, recordId: game.recordId })),
  );
}

interface Options {
  accountsRef: RefObject<PlayerAccount[]>;
  onResult: (accountId: string, recordId: string, analysis: GameAnalysis) => void;
  pushToast: (message: string, tone?: Toast['tone']) => void;
}

/** Checks imported games with Stockfish one at a time, in the background. */
export function useAnalysisQueue({ accountsRef, onResult, pushToast }: Options) {
  const [analysis, setAnalysis] = useState<AnalysisState>(IDLE);
  const jobs = useRef<Job[]>([]);
  const depthRef = useRef(IDLE.depth);
  const pausedRef = useRef(false);
  /** Raised to retire the current loop. A loop stops when its number is stale. */
  const generation = useRef(0);
  const loopActive = useRef(false);
  /** Stops the search of a retired loop, so it does not slow down a game in progress. */
  const search = useRef<AbortController | null>(null);

  const patch = useCallback((change: Partial<AnalysisState>) => setAnalysis((prev) => ({ ...prev, ...change })), []);

  const runLoop = useCallback(async () => {
    const mine = ++generation.current;
    const isCurrent = () => mine === generation.current;
    const depth = depthRef.current;
    let errorsInARow = 0;
    loopActive.current = true;
    search.current?.abort();
    const { signal } = (search.current = new AbortController());
    patch({ running: true, paused: false, depth, lastError: null });

    while (jobs.current.length && isCurrent() && !pausedRef.current) {
      const [job, ...rest] = jobs.current;
      jobs.current = rest;
      const account = accountsRef.current.find((a) => a.id === job.accountId);
      const game = account?.games.find((g) => g.recordId === job.recordId);
      if (!account || !game || analysisMatches(game.analysis, depth)) {
        setAnalysis((prev) => ({ ...prev, total: Math.max(prev.done, prev.total - 1) }));
        continue;
      }
      patch({ current: `${account.displayName} against ${game.opponent || 'an unknown player'}` });
      try {
        const result = await analyzeGame(game, depth, (fen, d) => getStockfish().evaluate(fen, d, signal), { signal });
        if (!isCurrent()) return;
        onResult(job.accountId, job.recordId, result);
        errorsInARow = 0;
        setAnalysis((prev) => ({ ...prev, done: prev.done + 1 }));
      } catch (err) {
        if (!isCurrent()) return;
        errorsInARow++;
        patch({ lastError: err instanceof Error ? err.message : 'The engine stopped.' });
        if (errorsInARow >= MAX_ERRORS_IN_A_ROW) jobs.current = [];
      }
    }

    if (!isCurrent()) return;
    loopActive.current = false;
    const paused = pausedRef.current && jobs.current.length > 0;
    patch({ running: false, paused, current: '' });
    if (!paused && errorsInARow === 0) pushToast('All games are checked. The reports are complete.', 'success');
  }, [accountsRef, onResult, patch, pushToast]);

  /** Add every unchecked game at this depth and start, or keep, the loop. */
  const startAnalysis = useCallback((depth: number) => {
    const restart = depth !== depthRef.current;
    depthRef.current = depth;
    const queued = jobsFor(accountsRef.current, depth);
    jobs.current = queued;
    pausedRef.current = false;
    if (!queued.length) return;
    if (loopActive.current && !restart) {
      // The loop is on one game already; it is still in the new list and will be skipped once done.
      setAnalysis((prev) => ({ ...prev, paused: false, total: prev.done + queued.length }));
      return;
    }
    setAnalysis((prev) => ({ ...prev, done: 0, total: queued.length }));
    void runLoop();
  }, [accountsRef, runLoop]);

  const pauseAnalysis = useCallback(() => {
    pausedRef.current = true;
    patch({ paused: true });
  }, [patch]);

  const resumeAnalysis = useCallback(() => startAnalysis(depthRef.current), [startAnalysis]);

  const cancelAnalysis = useCallback(() => {
    generation.current++;
    search.current?.abort();
    loopActive.current = false;
    pausedRef.current = false;
    jobs.current = [];
    setAnalysis({ ...IDLE, depth: depthRef.current });
  }, []);

  return { analysis, startAnalysis, pauseAnalysis, resumeAnalysis, cancelAnalysis };
}
