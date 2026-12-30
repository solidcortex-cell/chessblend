import type { StoredGame, Termination } from '../../types';
import { scoreOf } from '../chess';
import { pct } from './gameScan';

export interface ClockStats {
  clockedMoves: number;
  troubleMoves: number;
  gamesWithClocks: number;
  timeoutLosses: number;
  resignationLosses: number;
  checkmateLosses: number;
  otherLosses: number;
  losses: number;
  terminationCounts: Record<Termination, number>;
  timeTroubleRate: number | null;
  timeoutRate: number;
  resignationRateOfLosses: number | null;
}

export function computeClockStats(games: StoredGame[], totalGames: number): ClockStats {
  let clockedMoves = 0;
  let troubleMoves = 0;
  let gamesWithClocks = 0;
  let timeoutLosses = 0;
  let resignationLosses = 0;
  let checkmateLosses = 0;
  let otherLosses = 0;
  let losses = 0;
  const terminationCounts: Record<Termination, number> = {
    checkmate: 0,
    resignation: 0,
    timeout: 0,
    draw: 0,
    abandoned: 0,
    other: 0,
  };
  for (const game of games) {
    terminationCounts[game.termination]++;
    if (game.result === 'loss') {
      losses++;
      if (game.termination === 'timeout') timeoutLosses++;
      else if (game.termination === 'resignation') resignationLosses++;
      else if (game.termination === 'checkmate') checkmateLosses++;
      else otherLosses++;
    }
    if (!game.clocks || !game.initialClock || game.initialClock <= 0) continue;
    let anyClock = false;
    for (let i = 0; i < game.moves.length; i++) {
      if ((i % 2 === 0 ? 'w' : 'b') !== game.playerColor) continue;
      const remain = game.clocks[i];
      if (remain === null || remain === undefined) continue;
      anyClock = true;
      clockedMoves++;
      if (remain < 0.2 * game.initialClock) troubleMoves++;
    }
    if (anyClock) gamesWithClocks++;
  }
  const timeTroubleRate = pct(troubleMoves, clockedMoves);
  const timeoutRate = pct(timeoutLosses, totalGames) ?? 0;
  const resignationRateOfLosses = pct(resignationLosses, losses);
  return {
    clockedMoves,
    troubleMoves,
    gamesWithClocks,
    timeoutLosses,
    resignationLosses,
    checkmateLosses,
    otherLosses,
    losses,
    terminationCounts,
    timeTroubleRate,
    timeoutRate,
    resignationRateOfLosses,
  };
}

export interface StreakStats {
  longestStreak: number;
  streakRuns3: number;
  recoveryN: number;
  recoveryRaw: number | null;
}

export function computeStreakStats(games: StoredGame[]): StreakStats {
  // Losing streaks and recovery after a loss, in chronological order.
  const ordered = [...games].sort((a, b) => (a.date || 0) - (b.date || 0) || a.recordId.localeCompare(b.recordId));
  let currentStreak = 0;
  let longestStreak = 0;
  let streakRuns3 = 0;
  let recoverySum = 0;
  let recoveryN = 0;
  for (let i = 0; i < ordered.length; i++) {
    const g = ordered[i];
    if (g.result === 'loss') {
      currentStreak++;
      if (currentStreak > longestStreak) longestStreak = currentStreak;
    } else {
      if (currentStreak >= 3) streakRuns3++;
      currentStreak = 0;
    }
    if (i > 0 && ordered[i - 1].result === 'loss') {
      recoverySum += scoreOf(g.result);
      recoveryN++;
    }
  }
  if (currentStreak >= 3) streakRuns3++;
  const recoveryRaw = recoveryN > 0 ? (recoverySum / recoveryN) * 100 : null;
  return { longestStreak, streakRuns3, recoveryN, recoveryRaw };
}
