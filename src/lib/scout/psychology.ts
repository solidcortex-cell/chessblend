import { clamp } from '../chess';
import type { PsychologyTile, RadarPoint } from './types';

export function buildPsychology(input: {
  analyzedCount: number;
  stabilityMean: number | null;
  stabilitySd: number | null;
  tiltDrop: number | null;
  tiltSampleCount: number;
  recoveryRaw: number | null;
  recoveryN: number;
  clockedMoves: number;
  gamesWithClocks: number;
  timeTroubleRate: number | null;
  timeoutLosses: number;
  timeoutRate: number;
  resignationRateOfLosses: number | null;
  resignationLosses: number;
  losses: number;
  longestStreak: number;
  streakRuns3: number;
  totalGames: number;
}): { radar: RadarPoint[]; tiles: PsychologyTile[] } {
  const {
    analyzedCount,
    stabilityMean,
    stabilitySd,
    tiltDrop,
    tiltSampleCount,
    recoveryRaw,
    recoveryN,
    clockedMoves,
    gamesWithClocks,
    timeTroubleRate,
    timeoutLosses,
    timeoutRate,
    resignationRateOfLosses,
    resignationLosses,
    losses,
    longestStreak,
    streakRuns3,
    totalGames,
  } = input;
  const stabilityValue = stabilitySd !== null ? clamp(100 - stabilitySd / 4, 0, 100) : null;
  const tiltValue = tiltDrop !== null ? clamp(100 - tiltDrop * 2.5, 0, 100) : null;
  const recoveryValue = recoveryRaw;
  const clockComposure =
    clockedMoves > 0
      ? clamp(100 - ((timeTroubleRate ?? 0) * 0.7 + timeoutRate * 1.2), 0, 100)
      : null;
  // With games but no losses there is nothing to resign, so the score is 100.
  // With no games in the sample it is unknown (null), never a made-up 100.
  const playsOutLosses =
    totalGames === 0 ? null : resignationRateOfLosses !== null ? clamp(100 - resignationRateOfLosses, 0, 100) : 100;
  const streakResistance = totalGames > 0 ? clamp(100 - longestStreak * 20, 0, 100) : null;

  const radar: RadarPoint[] = [
    {
      key: 'stability',
      label: 'Stability',
      value: stabilityValue,
      raw: stabilitySd !== null ? `±${Math.round(stabilitySd)} Elo spread between games` : 'Needs engine analysis',
      detail:
        stabilitySd !== null
          ? `How much the estimated performance changes from game to game. Each game has an estimated Elo; this is their standard deviation around the mean of ${Math.round(stabilityMean ?? 0)}. A 400-point spread scores 0 and a 0-point spread scores 100.`
          : 'Run background analysis on at least two games to measure game-to-game stability.',
      sample: `${analyzedCount} analyzed game${analyzedCount === 1 ? '' : 's'}`,
    },
    {
      key: 'tilt',
      label: 'Recovery after a blunder',
      value: tiltValue,
      raw: tiltDrop !== null ? `${tiltDrop.toFixed(1)} accuracy points lost after the first blunder` : 'Needs engine analysis',
      detail:
        tiltDrop !== null
          ? `Compares accuracy in the next few moves after the first blunder with accuracy before it. A 10-point drop scores 75. This is a measure of the moves, not of the player’s mood.`
          : 'Needs at least two player moves before and two after the first blunder in analyzed games.',
      sample: `${tiltSampleCount} analyzed game${tiltSampleCount === 1 ? '' : 's'} with a first blunder and enough moves after it`,
    },
    {
      key: 'recovery',
      label: 'Bounce-back score',
      value: recoveryValue,
      raw: recoveryRaw !== null ? `${recoveryRaw.toFixed(0)}% score after a loss` : 'No games after a loss',
      detail: 'Match score in the game immediately after a loss, in date order. A win scores 100%, a draw 50% and a loss 0%.',
      sample: `${recoveryN} game${recoveryN === 1 ? '' : 's'} played after a loss`,
    },
    {
      key: 'clock',
      label: 'Clock composure',
      value: clockComposure,
      raw:
        timeTroubleRate !== null
          ? `${timeTroubleRate.toFixed(1)}% of clocked moves under 20% time; ${timeoutLosses} timeout${timeoutLosses === 1 ? '' : 's'}`
          : 'No clock data',
      detail: 'Starts at 100 and drops with moves made in low time and with losses on time. Lower means more clock pressure.',
      sample: `${clockedMoves} clocked player move${clockedMoves === 1 ? '' : 's'} across ${gamesWithClocks} game${gamesWithClocks === 1 ? '' : 's'}`,
    },
    {
      key: 'fight',
      label: 'Plays out losses',
      value: playsOutLosses,
      raw: resignationRateOfLosses !== null ? `${resignationRateOfLosses.toFixed(0)}% of losses ended by resignation` : 'No losses in sample',
      detail: '100 minus the share of losses that ended by resignation. Checkmates and timeouts count as losses in the denominator. Resigning a lost game can be sensible, so read this with the position and the clock.',
      sample: `${losses} loss${losses === 1 ? '' : 'es'} in sample`,
    },
    {
      key: 'streaks',
      label: 'Streak resistance',
      value: streakResistance,
      raw: totalGames > 0 ? `Longest losing run: ${longestStreak} · ${streakRuns3} run${streakRuns3 === 1 ? '' : 's'} of 3+` : 'No games',
      detail: 'Starts at 100 and loses 20 points for each loss in the longest losing streak. A run of games in one session can also explain this.',
      sample: `${totalGames} game${totalGames === 1 ? '' : 's'} in date order`,
    },
  ];

  const tiles: PsychologyTile[] = [
    {
      key: 'stability',
      label: 'Stability',
      value: stabilitySd !== null ? `${Math.round(stabilityMean ?? 0)} ± ${Math.round(stabilitySd)}` : 'Pending',
      detail: 'Average estimated game Elo ± the standard deviation across analyzed games.',
      sample: `${analyzedCount} analyzed game${analyzedCount === 1 ? '' : 's'}`,
      tone: stabilitySd !== null ? (stabilityValue! >= 70 ? 'good' : stabilityValue! >= 45 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'tilt',
      label: 'Accuracy after a blunder',
      value: tiltDrop !== null ? `${tiltDrop.toFixed(1)} points lost` : 'Pending',
      detail: 'Average accuracy drop in the moves right after the first blunder in a game, compared with the moves before it.',
      sample: `${tiltSampleCount} game${tiltSampleCount === 1 ? '' : 's'}`,
      tone: tiltDrop !== null ? (tiltDrop <= 4 ? 'good' : tiltDrop <= 12 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'recovery',
      label: 'Bounce-back score',
      value: recoveryRaw !== null ? `${recoveryRaw.toFixed(0)}%` : '—',
      detail: 'Match score in the game immediately after a loss.',
      sample: `${recoveryN} bounce-back game${recoveryN === 1 ? '' : 's'}`,
      tone: recoveryRaw !== null ? (recoveryRaw >= 60 ? 'good' : recoveryRaw >= 40 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'trouble',
      label: 'Low-time moves',
      value: timeTroubleRate !== null ? `${timeTroubleRate.toFixed(1)}%` : '—',
      detail: 'Share of clocked player moves made with under 20% of the starting clock left.',
      sample: `${clockedMoves} clocked move${clockedMoves === 1 ? '' : 's'} · ${gamesWithClocks} game${gamesWithClocks === 1 ? '' : 's'}`,
      tone: timeTroubleRate !== null ? (timeTroubleRate <= 8 ? 'good' : timeTroubleRate <= 20 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'timeouts',
      label: 'Timeouts',
      value: `${timeoutLosses}`,
      detail: 'Number of games in the sample lost on time.',
      sample: `${timeoutRate.toFixed(1)}% of ${totalGames} game${totalGames === 1 ? '' : 's'}`,
      tone: timeoutLosses === 0 ? 'good' : timeoutLosses <= 1 ? 'warn' : 'bad',
    },
    {
      key: 'resignations',
      label: 'Resignations',
      value: resignationRateOfLosses !== null ? `${resignationRateOfLosses.toFixed(0)}%` : '—',
      detail: 'Share of losses that ended by resignation. The denominator is losses only.',
      sample: `${resignationLosses} of ${losses} loss${losses === 1 ? '' : 'es'}`,
      tone: resignationRateOfLosses !== null ? (resignationRateOfLosses <= 40 ? 'good' : resignationRateOfLosses <= 70 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'streaks',
      label: 'Losing streaks',
      value: `${longestStreak}`,
      detail: 'Longest run of consecutive losses; second figure is runs of three or more losses.',
      sample: `${streakRuns3} run${streakRuns3 === 1 ? '' : 's'} of 3+ in ${totalGames} game${totalGames === 1 ? '' : 's'}`,
      tone: longestStreak <= 1 ? 'good' : longestStreak === 2 ? 'warn' : 'bad',
    },
  ];
  return { radar, tiles };
}
