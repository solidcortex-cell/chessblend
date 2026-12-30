import { resultLine } from './gameScan';
import type {
  Advice,
  BeatRecommendations,
  CounterRow,
  EndgameStats,
  Insight,
  OpeningRow,
} from './types';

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
  const weakestFamily = [...families].filter((r) => r.games >= 4).sort((a, b) => a.scorePct - b.scorePct || b.games - a.games)[0];
  const strongestFamily = [...families].filter((r) => r.games >= 4).sort((a, b) => b.scorePct - a.scorePct || b.games - a.games)[0];

  if (strongestFamily && strongestFamily.scorePct >= 60) {
    strengths.push({
      title: `Comfortable in ${strongestFamily.family}`,
      detail: `Scores ${strongestFamily.scorePct.toFixed(0)}% with ${strongestFamily.color === 'w' ? 'White' : 'Black'} (${resultLine(strongestFamily.wins, strongestFamily.draws, strongestFamily.losses)}).`,
      tone: 'positive',
    });
  }
  if (endgame.upGames >= 3 && (endgame.conversionPct ?? 0) >= 67) {
    strengths.push({
      title: 'Converts endgame edges',
      detail: `Won ${endgame.upWins} of ${endgame.upGames} games that reached an endgame with a lead of at least two pawns (${endgame.conversionPct!.toFixed(0)}%).`,
      tone: 'positive',
    });
  }
  if (endgame.downGames >= 3 && (endgame.savePct ?? 0) >= 50) {
    strengths.push({
      title: 'Fights in worse endgames',
      detail: `Saved ${endgame.downWins + endgame.downDraws} of ${endgame.downGames} endgames entered at least two pawns down (${endgame.savePct!.toFixed(0)}%).`,
      tone: 'positive',
    });
  }
  if (classifiedMoves >= 20 && blunderRate !== null && blunderRate <= 0.03) {
    strengths.push({
      title: 'Low blunder rate',
      detail: `${(blunderRate * 100).toFixed(1)}% of analyzed moves were Stockfish-classified blunders (${blunders} of ${classifiedMoves}).`,
      tone: 'positive',
    });
  }
  if (brilliantMoves >= 2) {
    strengths.push({
      title: 'Finds engine-verified sacrifices',
      detail: `${brilliantMoves} brilliant moves in ${analyzedCount} analyzed games: sound sacrifices where Stockfish keeps the player winning.`,
      tone: 'positive',
    });
  }
  if (recoveryN >= 3 && recoveryRaw !== null && recoveryRaw >= 60) {
    strengths.push({ title: 'Bounces back after losses', detail: `Scores ${recoveryRaw.toFixed(0)}% in the game immediately after a loss (n=${recoveryN}).`, tone: 'positive' });
  }
  if (clockedMoves >= 30 && timeTroubleRate !== null && timeTroubleRate <= 8) {
    strengths.push({ title: 'Manages the clock', detail: `Only ${timeTroubleRate.toFixed(1)}% of clocked moves were made under 20% time (n=${clockedMoves}).`, tone: 'positive' });
  }

  if (weakestFamily && weakestFamily.scorePct <= 35) {
    weaknesses.push({
      title: `Struggles in ${weakestFamily.family}`,
      detail: `Scores ${weakestFamily.scorePct.toFixed(0)}% in ${weakestFamily.games} games with ${weakestFamily.color === 'w' ? 'White' : 'Black'} (${resultLine(weakestFamily.wins, weakestFamily.draws, weakestFamily.losses)}).`,
      tone: 'negative',
    });
  }
  if (classifiedMoves >= 20 && blunderRate !== null && blunderRate >= 0.05) {
    weaknesses.push({
      title: 'Blunder-prone',
      detail: `${(blunderRate * 100).toFixed(1)}% of analyzed moves were blunders, ${mistakes} were mistakes and ${inaccuracies} were inaccuracies (n=${classifiedMoves} moves).`,
      tone: 'negative',
    });
  }
  if (clockedMoves >= 20 && timeTroubleRate !== null && timeTroubleRate >= 15) {
    weaknesses.push({
      title: 'Gets into time trouble',
      detail: `${timeTroubleRate.toFixed(1)}% of clocked moves were played with under 20% of the initial clock left (${troubleMoves} of ${clockedMoves} moves).`,
      tone: 'negative',
    });
  }
  if (timeoutLosses > 0) {
    weaknesses.push({ title: 'Loses on time', detail: `${timeoutLosses} of ${totalGames} games in the sample ended in a timeout loss.`, tone: 'negative' });
  }
  if (longestStreak >= 3) {
    weaknesses.push({
      title: 'Can go on losing runs',
      detail: `Longest losing streak is ${longestStreak} games; ${streakRuns3} separate run${streakRuns3 === 1 ? '' : 's'} of three or more losses.`,
      tone: 'negative',
    });
  }
  if (endgame.upGames >= 3 && endgame.conversionPct !== null && endgame.conversionPct < 50) {
    weaknesses.push({
      title: 'Misses endgame conversions',
      detail: `Won only ${endgame.upWins} of ${endgame.upGames} endgames entered at least two pawns up (${endgame.conversionPct.toFixed(0)}%).`,
      tone: 'negative',
    });
  }
  if (endgame.downGames >= 3 && endgame.savePct !== null && endgame.savePct < 25) {
    weaknesses.push({
      title: 'Rarely saves worse endgames',
      detail: `Scored in only ${endgame.downWins + endgame.downDraws} of ${endgame.downGames} endgames entered at least two pawns down (${endgame.savePct.toFixed(0)}%).`,
      tone: 'negative',
    });
  }
  if (recoveryN >= 3 && recoveryRaw !== null && recoveryRaw < 34) {
    weaknesses.push({ title: 'Slow to recover from a loss', detail: `Scores ${recoveryRaw.toFixed(0)}% right after a loss (n=${recoveryN}).`, tone: 'negative' });
  }
  if (classifiedMoves >= 20 && missedMates > 0) {
    weaknesses.push({ title: 'Missed forced mates', detail: `${missedMates} positions where Stockfish found a forced mate and the player chose another move (n=${classifiedMoves} analyzed moves).`, tone: 'negative' });
  }
  if (!strengths.length) {
    strengths.push({
      title: 'No standout strength yet',
      detail: totalGames < 5 ? `Only ${totalGames} game${totalGames === 1 ? '' : 's'} in this sample. Import more games for stable strengths.` : 'No strength rule triggered at the current sample size. Treat this as noise, not a verdict.',
      tone: 'info',
    });
  }
  if (!weaknesses.length) {
    weaknesses.push({
      title: 'No clear weakness in this sample',
      detail: totalGames < 5 ? `Only ${totalGames} game${totalGames === 1 ? '' : 's'} in this sample.` : 'No weakness rule triggered. Check the tabs for the underlying numbers and sample sizes.',
      tone: 'info',
    });
  }

  if (predictabilityValue !== null && predictabilityValue >= 0.6) {
    advice.push({
      title: 'Prepare against their main moves',
      detail: `They choose their most frequent move ${(predictabilityValue * 100).toFixed(0)}% of the time in repeated positions (n=${repeatedPositions} positions, ${shareWeight} move instances). Have a response ready in your main line.`,
    });
  }
  if (limited && topFamilyRow && topFamilyShare !== null) {
    advice.push({
      title: 'Take them out of their comfort zone',
      detail: `Their top opening family, ${topFamilyRow.family}, is ${(topFamilyShare * 100).toFixed(0)}% of all games in the sample (${topFamilyRow.games} of ${totalGames}). A sound sideline early can reach positions where they have less history.`,
    });
  }
  if (weakestFamily && weakestFamily.scorePct <= 40) {
    advice.push({
      title: `Invite ${weakestFamily.family}`,
      detail: `They score ${weakestFamily.scorePct.toFixed(0)}% there (${weakestFamily.wins}W ${weakestFamily.draws}D ${weakestFamily.losses}L, n=${weakestFamily.games}). The Openings tab lists the opponent replies that hurt them most.`,
    });
  }
  if (timeTroubleRate !== null && timeTroubleRate >= 15) {
    advice.push({
      title: 'Make the clock work against them',
      detail: `${timeTroubleRate.toFixed(0)}% of their clocked moves came with under 20% time left (n=${clockedMoves} moves). Keep pieces on and avoid simplifying into an easy draw.`,
    });
  }
  if (blunderRate !== null && blunderRate >= 0.05) {
    advice.push({
      title: 'Create forcing decisions',
      detail: `They blunder in ${(blunderRate * 100).toFixed(1)}% of analyzed moves (${blunders} of ${classifiedMoves}; ${analyzedCount} games analyzed). Tactical positions with several candidate moves are your best practical chance.`,
    });
  }
  if (endgame.upGames >= 3 && endgame.conversionPct !== null && endgame.conversionPct < 55) {
    advice.push({
      title: 'Offer an endgame escape hatch',
      detail: `When you are worse, steer toward an endgame: they converted only ${endgame.upWins} of ${endgame.upGames} endgames entered with a two-pawn lead (${endgame.conversionPct.toFixed(0)}%).`,
    });
  }
  if (!advice.length) {
    advice.push({
      title: 'More data will sharpen this plan',
      detail: totalGames < 8 ? `The sample is ${totalGames} game${totalGames === 1 ? '' : 's'}. Import more games and run engine analysis so the advice can use your rival's actual patterns.` : 'No specific plan is supported by the current sample. Review Openings, Tactics and Rivals for the closest edges.',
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
