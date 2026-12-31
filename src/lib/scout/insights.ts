import { resultLine } from './gameScan';
import type {
  Advice,
  BeatRecommendations,
  CounterRow,
  EndgameStats,
  Insight,
  OpeningRow,
} from './types';

/** Fewer games than this is a lead, not a pattern. */
export const ANECDOTAL_GAMES = 5;

export function buildInsights(input: {
  families: OpeningRow[];
  endgame: EndgameStats;
  classifiedMoves: number;
  blunderRate: number | null;
  blunders: number;
  mistakes: number;
  inaccuracies: number;
  brilliantMoves: number;
  analyzedCount: number;
  recoveryN: number;
  recoveryRaw: number | null;
  clockedMoves: number;
  troubleMoves: number;
  timeTroubleRate: number | null;
  timeoutLosses: number;
  totalGames: number;
  longestStreak: number;
  streakRuns3: number;
  missedMates: number;
  predictabilityValue: number | null;
  repeatedPositions: number;
  shareWeight: number;
  limited: boolean;
  topFamilyRow: OpeningRow | null;
  topFamilyShare: number | null;
  counters: CounterRow[];
  gambits: OpeningRow[];
}): { strengths: Insight[]; weaknesses: Insight[]; advice: Advice[]; recommendations: BeatRecommendations } {
  const {
    families,
    endgame,
    classifiedMoves,
    blunderRate,
    blunders,
    mistakes,
    inaccuracies,
    brilliantMoves,
    analyzedCount,
    recoveryN,
    recoveryRaw,
    clockedMoves,
    troubleMoves,
    timeTroubleRate,
    timeoutLosses,
    totalGames,
    longestStreak,
    streakRuns3,
    missedMates,
    predictabilityValue,
    repeatedPositions,
    shareWeight,
    limited,
    topFamilyRow,
    topFamilyShare,
    counters,
    gambits,
  } = input;
  const strengths: Insight[] = [];
  const weaknesses: Insight[] = [];
  const advice: Advice[] = [];
  const sampleFamilies = families.filter((r) => r.games >= ANECDOTAL_GAMES);
  const weakestFamily = [...sampleFamilies].sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)[0];
  const strongestFamily = [...sampleFamilies].sort((a, b) => b.scorePct - a.scorePct || b.games - a.games)[0];
  const colorName = (color: OpeningRow['color']) => (color === 'w' ? 'White' : 'Black');
  const smallSample = totalGames < ANECDOTAL_GAMES;

  if (strongestFamily && strongestFamily.scorePct >= 60) {
    strengths.push({
      title: `Scores well in ${strongestFamily.family}`,
      detail: `Scores ${strongestFamily.scorePct.toFixed(0)}% as ${colorName(strongestFamily.color)} in ${strongestFamily.games} games (${resultLine(strongestFamily.wins, strongestFamily.draws, strongestFamily.losses)}). Results show what happened in this sample, not proof that the opening is the cause.`,
      tone: 'positive',
    });
  }
  if (endgame.upGames >= 3 && (endgame.conversionPct ?? 0) >= 67) {
    strengths.push({
      title: 'Converts two-pawn endgame leads',
      detail: `Won ${endgame.upWins} of ${endgame.upGames} analyzed games after reaching a winning advantage of at least +2.00 (${endgame.conversionPct!.toFixed(0)}%). Clean conversions (held for at least 5 player moves): ${endgame.cleanWins}; short or interrupted wins: ${endgame.immediateWins}.`,
      tone: 'positive',
    });
  }
  if (endgame.downGames >= 3 && (endgame.savePct ?? 0) >= 50) {
    strengths.push({
      title: 'Fights back in worse endgames',
      detail: `Saved ${endgame.downWins + endgame.downDraws} of ${endgame.downGames} endgames entered at least two pawns down (${endgame.savePct!.toFixed(0)}%: ${endgame.downWins} win${endgame.downWins === 1 ? '' : 's'}, ${endgame.downDraws} draw${endgame.downDraws === 1 ? '' : 's'}).`,
      tone: 'positive',
    });
  }
  if (classifiedMoves >= 20 && blunderRate !== null && blunderRate <= 0.03) {
    strengths.push({
      title: 'Rarely blunders',
      detail: `Stockfish graded ${(blunderRate * 100).toFixed(1)}% of analyzed moves as blunders: ${blunders} of ${classifiedMoves} moves. A blunder loses more than 2.0 pawns of evaluation.`,
      tone: 'positive',
    });
  }
  if (brilliantMoves >= 2) {
    strengths.push({
      title: 'Finds sound sacrifices',
      detail: `${brilliantMoves} brilliant moves in ${analyzedCount} analyzed games. Each is a sacrifice where Stockfish still rates the player as winning.`,
      tone: 'positive',
    });
  }
  if (recoveryN >= 3 && recoveryRaw !== null && recoveryRaw >= 60) {
    strengths.push({
      title: 'Bounces back after a loss',
      detail: `Scores ${recoveryRaw.toFixed(0)}% in the game immediately after a loss (n=${recoveryN} games).`,
      tone: 'positive',
    });
  }
  if (clockedMoves >= 30 && timeTroubleRate !== null && timeTroubleRate <= 8) {
    strengths.push({
      title: 'Manages the clock',
      detail: `Only ${timeTroubleRate.toFixed(1)}% of clocked moves were made with under 20% of the starting clock left (${clockedMoves} moves with clock data).`,
      tone: 'positive',
    });
  }

  if (weakestFamily && weakestFamily.scorePct <= 35) {
    weaknesses.push({
      title: `Scores poorly in ${weakestFamily.family}`,
      detail: `Scores ${weakestFamily.scorePct.toFixed(0)}% as ${colorName(weakestFamily.color)} in ${weakestFamily.games} games (${resultLine(weakestFamily.wins, weakestFamily.draws, weakestFamily.losses)}). Review the games before changing the opening. Results alone do not show the cause.`,
      tone: 'negative',
    });
  }
  if (classifiedMoves >= 20 && blunderRate !== null && blunderRate >= 0.05) {
    weaknesses.push({
      title: 'Frequent blunders',
      detail: `Stockfish graded ${(blunderRate * 100).toFixed(1)}% of analyzed moves as blunders (${blunders} of ${classifiedMoves}). There were also ${mistakes} mistake${mistakes === 1 ? '' : 's'} and ${inaccuracies} inaccurac${inaccuracies === 1 ? 'y' : 'ies'}.`,
      tone: 'negative',
    });
  }
  if (clockedMoves >= 20 && timeTroubleRate !== null && timeTroubleRate >= 15) {
    weaknesses.push({
      title: 'Gets into time trouble',
      detail: `${timeTroubleRate.toFixed(1)}% of clocked moves were played with under 20% of the starting clock left (${troubleMoves} of ${clockedMoves} moves).`,
      tone: 'negative',
    });
  }
  if (timeoutLosses > 0) {
    weaknesses.push({
      title: 'Loses on time',
      detail: `${timeoutLosses} of ${totalGames} games in the sample ended in a timeout loss.`,
      tone: 'negative',
    });
  }
  if (longestStreak >= 3) {
    weaknesses.push({
      title: 'Has losing runs',
      detail: `Longest losing streak: ${longestStreak} games. There ${streakRuns3 === 1 ? 'was' : 'were'} ${streakRuns3} run${streakRuns3 === 1 ? '' : 's'} of three or more losses. Check whether these games were played tired, fast, or in one session.`,
      tone: 'negative',
    });
  }
  if (endgame.upGames >= 3 && endgame.conversionPct !== null && endgame.conversionPct < 50) {
    weaknesses.push({
      title: 'Misses endgame wins',
      detail: `Won only ${endgame.upWins} of ${endgame.upGames} analyzed games after reaching a winning advantage of at least +2.00 (${endgame.conversionPct.toFixed(0)}%; ${endgame.failedConversions} failed conversion${endgame.failedConversions === 1 ? '' : 's'}).`,
      tone: 'negative',
    });
  }
  if (endgame.downGames >= 3 && endgame.savePct !== null && endgame.savePct < 25) {
    weaknesses.push({
      title: 'Rarely saves worse endgames',
      detail: `Saved only ${endgame.downWins + endgame.downDraws} of ${endgame.downGames} endgames entered at least two pawns down (${endgame.savePct.toFixed(0)}%).`,
      tone: 'negative',
    });
  }
  if (recoveryN >= 3 && recoveryRaw !== null && recoveryRaw < 34) {
    weaknesses.push({
      title: 'Slow to recover after a loss',
      detail: `Scores ${recoveryRaw.toFixed(0)}% in the game right after a loss (n=${recoveryN} games).`,
      tone: 'negative',
    });
  }
  if (classifiedMoves >= 20 && missedMates > 0) {
    weaknesses.push({
      title: 'Missed checkmates',
      detail: `${missedMates} position${missedMates === 1 ? '' : 's'} with a forced checkmate available: another move was played (${classifiedMoves} analyzed moves).`,
      tone: 'negative',
    });
  }
  if (!strengths.length) {
    strengths.push({
      title: 'No clear strength yet',
      detail: smallSample
        ? `Only ${totalGames} game${totalGames === 1 ? '' : 's'} in this sample. A pattern needs at least ${ANECDOTAL_GAMES} games.`
        : 'No strength rule fired at this sample size. This is normal. Treat it as a rough guide, not a verdict.',
      tone: 'info',
    });
  }
  if (!weaknesses.length) {
    weaknesses.push({
      title: 'No clear weakness yet',
      detail: smallSample
        ? `Only ${totalGames} game${totalGames === 1 ? '' : 's'} in this sample. Import more games for a useful weakness.`
        : 'No weakness rule fired. Look at the numbers in the other tabs and at the sample sizes.',
      tone: 'info',
    });
  }

  if (predictabilityValue !== null && predictabilityValue >= 0.6) {
    advice.push({
      title: 'Prepare for their main move',
      detail: `In repeated positions they choose their most common move ${(predictabilityValue * 100).toFixed(0)}% of the time (${repeatedPositions} repeated positions, ${shareWeight} move instances). Have a plan ready for that move.`,
    });
  }
  if (limited && topFamilyRow && topFamilyShare !== null) {
    advice.push({
      title: 'Take them away from their main opening',
      detail: `Their most-played opening family, ${topFamilyRow.family}, is ${(topFamilyShare * 100).toFixed(0)}% of the sample (${topFamilyRow.games} of ${totalGames} games). Try to reach positions where they have less experience.`,
    });
  }
  if (weakestFamily && weakestFamily.scorePct <= 40) {
    advice.push({
      title: `Try to steer into ${weakestFamily.family}`,
      detail: `They score ${weakestFamily.scorePct.toFixed(0)}% there (${resultLine(weakestFamily.wins, weakestFamily.draws, weakestFamily.losses)}, n=${weakestFamily.games}). The Openings tab lists the replies that hurt them most.`,
    });
  }
  if (timeTroubleRate !== null && timeTroubleRate >= 15) {
    advice.push({
      title: 'Make the clock work against them',
      detail: `${timeTroubleRate.toFixed(0)}% of their clocked moves came with under 20% time left (n=${clockedMoves} moves). Keep the position complex and avoid easy simplifications.`,
    });
  }
  if (blunderRate !== null && blunderRate >= 0.05) {
    advice.push({
      title: 'Create forcing decisions',
      detail: `They blunder in ${(blunderRate * 100).toFixed(1)}% of analyzed moves (${blunders} of ${classifiedMoves}; ${analyzedCount} games analyzed). Checks, captures and direct threats give them more chances to go wrong.`,
    });
  }
  if (endgame.upGames >= 3 && endgame.conversionPct !== null && endgame.conversionPct < 55) {
    advice.push({
      title: 'Offer an endgame escape hatch',
      detail: `When you are worse, steer toward an endgame: they won only ${endgame.upWins} of ${endgame.upGames} analyzed games after reaching a +2.00 advantage (${endgame.conversionPct.toFixed(0)}%).`,
    });
  }
  if (!advice.length) {
    advice.push({
      title: 'More games will sharpen this plan',
      detail: smallSample
        ? `The sample is ${totalGames} game${totalGames === 1 ? '' : 's'}. Import more games and run engine analysis so the advice uses real patterns.`
        : 'No specific plan is supported by this sample yet. Check Openings, Tactics and Rivals for the clearest leads.',
    });
  }

  const recommendedOpenings = [...families]
    .filter((row) => row.games >= 2)
    .sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)
    .slice(0, 3);
  const recommendedGambits = [...gambits]
    .sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)
    .slice(0, 3);
  const recommendations: BeatRecommendations = {
    responses: counters.slice(0, 3),
    openings: recommendedOpenings,
    gambits: recommendedGambits,
  };
  return { strengths, weaknesses, advice, recommendations };
}
