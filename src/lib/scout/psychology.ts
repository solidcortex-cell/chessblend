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
    clockedMoves > 0 || totalGames > 0
      ? clamp(100 - ((timeTroubleRate ?? 0) * 0.7 + timeoutRate * 1.2), 0, 100)
      : null;
  // With games but no losses there is nothing to resign, so fighting spirit is 100.
  // With no games in the sample it is unknown (null), never a fabricated 100.
  const fightingSpirit =
    totalGames === 0 ? null : resignationRateOfLosses !== null ? clamp(100 - resignationRateOfLosses, 0, 100) : 100;
  const streakResistance = totalGames > 0 ? clamp(100 - longestStreak * 20, 0, 100) : null;

  const radar: RadarPoint[] = [
    {
      key: 'stability',
      label: 'Stability',
      value: stabilityValue,
      raw: stabilitySd !== null ? `±${Math.round(stabilitySd)} Elo spread` : 'Needs engine analysis',
      detail:
        stabilitySd !== null
          ? `Less variation between games means a higher score. Standard deviation of game estimates is ${Math.round(stabilitySd)} Elo around a ${Math.round(stabilityMean ?? 0)} mean. 400 Elo spread = 0.`
          : 'Run background analysis on at least two games to measure game-to-game stability.',
      sample: `${analyzedCount} analyzed game${analyzedCount === 1 ? '' : 's'}`,
    },
    {
      key: 'tilt',
      label: 'Tilt resistance',
      value: tiltValue,
      raw: tiltDrop !== null ? `${tiltDrop.toFixed(1)} accuracy pts lost after a blunder` : 'Needs engine analysis',
      detail:
        tiltDrop !== null
          ? `Average move accuracy after the first blunder in a game, compared with accuracy before it. A 10-point accuracy drop = 75.`
          : 'Needs at least two player moves after a first blunder in analyzed games.',
      sample: `${tiltSampleCount} analyzed game${tiltSampleCount === 1 ? '' : 's'} with a first blunder`,
    },
    {
      key: 'recovery',
      label: 'Recovery',
      value: recoveryValue,
      raw: recoveryRaw !== null ? `${recoveryRaw.toFixed(0)}% score after a loss` : 'No games after a loss',
      detail: 'Points scored in the game immediately after a loss, in chronological order. 100 = won every bounce-back game.',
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
      detail: 'Starts at 100 and drops with time-trouble moves and losses on time. Lower means more clock pressure.',
      sample: `${clockedMoves} clocked player move${clockedMoves === 1 ? '' : 's'} across ${gamesWithClocks} game${gamesWithClocks === 1 ? '' : 's'}`,
    },
    {
      key: 'fight',
      label: 'Fighting spirit',
      value: fightingSpirit,
      raw: resignationRateOfLosses !== null ? `${resignationRateOfLosses.toFixed(0)}% of losses ended by resignation` : 'No losses in sample',
      detail: '100 minus the share of losses that ended by resignation. Checkmates and timeouts are not counted as resignations.',
      sample: `${losses} loss${losses === 1 ? '' : 'es'} in sample`,
    },
    {
      key: 'streaks',
      label: 'Streak resistance',
      value: streakResistance,
      raw: totalGames > 0 ? `Longest losing run: ${longestStreak} · ${streakRuns3} run${streakRuns3 === 1 ? '' : 's'} of 3+` : 'No games',
      detail: 'Starts at 100 and loses 20 points per consecutive loss in the longest losing streak.',
      sample: `${totalGames} game${totalGames === 1 ? '' : 's'} in chronological order`,
    },
  ];

  const tiles: PsychologyTile[] = [
    {
      key: 'stability',
      label: 'Stability',
      value: stabilitySd !== null ? `${Math.round(stabilityMean ?? 0)} ± ${Math.round(stabilitySd)}` : 'Pending',
      detail: 'Mean estimated game Elo ± standard deviation across analyzed games.',
      sample: `${analyzedCount} analyzed game${analyzedCount === 1 ? '' : 's'}`,
      tone: stabilitySd !== null ? (stabilityValue! >= 70 ? 'good' : stabilityValue! >= 45 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'tilt',
      label: 'Tilt under pressure',
      value: tiltDrop !== null ? `${tiltDrop.toFixed(1)} acc. pts` : 'Pending',
      detail: 'Average accuracy lost on the next moves after the first blunder in a game.',
      sample: `${tiltSampleCount} game${tiltSampleCount === 1 ? '' : 's'}`,
      tone: tiltDrop !== null ? (tiltDrop <= 4 ? 'good' : tiltDrop <= 12 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'recovery',
      label: 'Recovery',
      value: recoveryRaw !== null ? `${recoveryRaw.toFixed(0)}%` : '—',
      detail: 'Score in the game immediately after a loss.',
      sample: `${recoveryN} bounce-back game${recoveryN === 1 ? '' : 's'}`,
      tone: recoveryRaw !== null ? (recoveryRaw >= 60 ? 'good' : recoveryRaw >= 40 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'trouble',
      label: 'Time trouble',
      value: timeTroubleRate !== null ? `${timeTroubleRate.toFixed(1)}%` : '—',
      detail: 'Share of clocked player moves made with under 20% of the initial clock remaining.',
      sample: `${clockedMoves} clocked move${clockedMoves === 1 ? '' : 's'} · ${gamesWithClocks} game${gamesWithClocks === 1 ? '' : 's'}`,
      tone: timeTroubleRate !== null ? (timeTroubleRate <= 8 ? 'good' : timeTroubleRate <= 20 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'timeouts',
      label: 'Timeouts',
      value: `${timeoutLosses}`,
      detail: 'Losses on time divided by all games in the sample.',
      sample: `${timeoutRate.toFixed(1)}% of ${totalGames} game${totalGames === 1 ? '' : 's'}`,
      tone: timeoutLosses === 0 ? 'good' : timeoutLosses <= 1 ? 'warn' : 'bad',
    },
    {
      key: 'resignations',
      label: 'Resignations',
      value: resignationRateOfLosses !== null ? `${resignationRateOfLosses.toFixed(0)}%` : '—',
      detail: 'Share of losses that ended by resignation (denominator: losses only).',
      sample: `${resignationLosses} of ${losses} loss${losses === 1 ? '' : 'es'}`,
      tone: resignationRateOfLosses !== null ? (resignationRateOfLosses <= 40 ? 'good' : resignationRateOfLosses <= 70 ? 'warn' : 'bad') : 'neutral',
    },
    {
      key: 'streaks',
      label: 'Losing streaks',
      value: `${longestStreak}`,
      detail: 'Longest run of consecutive losses; second number is runs of three or more losses.',
      sample: `${streakRuns3} run${streakRuns3 === 1 ? '' : 's'} of 3+ in ${totalGames} game${totalGames === 1 ? '' : 's'}`,
      tone: longestStreak <= 1 ? 'good' : longestStreak === 2 ? 'warn' : 'bad',
    },
  ];
  return { radar, tiles };
}
