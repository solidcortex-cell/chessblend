import type { ScanResult } from './gameScan';
import type { BrilliantExample, TacticalStats } from './types';

export function buildTactics(input: {
  scanTotals: ScanResult;
  playerMovesAll: number;
  analyzedCount: number;
  classifiedMoves: number;
  blunderRate: number | null;
  mistakeRate: number | null;
  inaccuracyRate: number | null;
  bestMoveRate: number | null;
  brilliantMoves: number;
  brilliants: BrilliantExample[];
  sacrificeMoves: number;
  missedMates: number;
  blunders: number;
  mistakes: number;
  overallAcpl: number;
  overallAccuracy: number;
}): TacticalStats {
  const {
    scanTotals,
    playerMovesAll,
    analyzedCount,
    classifiedMoves,
    blunderRate,
    mistakeRate,
    inaccuracyRate,
    bestMoveRate,
    brilliantMoves,
    brilliants,
    sacrificeMoves,
    missedMates,
    blunders,
    mistakes,
    overallAcpl,
    overallAccuracy,
  } = input;
  const tactics: TacticalStats = {
    playerMoves: scanTotals.playerMoves,
    captures: scanTotals.captures,
    checks: scanTotals.checks,
    forks: scanTotals.forks,
    pins: scanTotals.pins,
    skewers: scanTotals.skewers,
    promotions: scanTotals.promotions,
    earlyQueenMoves: scanTotals.earlyQueenMoves,
    advancedPawnMoves: scanTotals.advancedPawnMoves,
    castlesKingside: scanTotals.castlesKingside,
    castlesQueenside: scanTotals.castlesQueenside,
    gamesWithCastle: scanTotals.castleGames.size,
    matingPatterns: [...scanTotals.matingPatterns.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    analysis: {
      games: analyzedCount,
      moves: classifiedMoves,
      blunderRate,
      mistakeRate,
      inaccuracyRate,
      bestMoveRate,
      brilliantMoves,
      brilliantExamples: brilliants.slice().sort((a, b) => (b.date || 0) - (a.date || 0)).slice(0, 12),
      sacrificeMoves,
      missedMates,
      acpl: overallAcpl,
      accuracy: overallAccuracy,
    },
    strengths: [],
    weaknesses: [],
  };
  if (classifiedMoves > 0) {
    const per100 = (n: number) => (100 * n) / classifiedMoves;
    if (brilliantMoves >= 1) {
      tactics.strengths.push({
        title: 'Finds sound sacrifices',
        detail: `${brilliantMoves} brilliant move${brilliantMoves === 1 ? '' : 's'} (${per100(brilliantMoves).toFixed(1)} per 100 analyzed moves). Each is a sacrifice where Stockfish still rates the player as winning (n=${classifiedMoves} moves, ${analyzedCount} games).`,
        tone: 'positive',
      });
    }
    if (bestMoveRate !== null && bestMoveRate >= 0.35) {
      tactics.strengths.push({
        title: 'Often finds Stockfish’s top move',
        detail: `Matches Stockfish’s first choice on ${(bestMoveRate * 100).toFixed(0)}% of analyzed moves (n=${classifiedMoves}).`,
        tone: 'positive',
      });
    }
    if (scanTotals.forks + scanTotals.pins + scanTotals.skewers > 0 && playerMovesAll > 0) {
      const rate = (100 * (scanTotals.forks + scanTotals.pins + scanTotals.skewers)) / playerMovesAll;
      if (rate >= 2.5) {
        tactics.strengths.push({
          title: 'Creates tactical chances',
          detail: `${rate.toFixed(1)} new forks, pins or skewers per 100 player moves (${scanTotals.forks + scanTotals.pins + scanTotals.skewers} in ${playerMovesAll} moves).`,
          tone: 'positive',
        });
      }
    }
    if (blunderRate !== null && blunderRate >= 0.05) {
      tactics.weaknesses.push({
        title: 'Frequent blunders',
        detail: `${(blunderRate * 100).toFixed(1)}% of analyzed moves lost more than 2.0 pawns (${blunders} of ${classifiedMoves} moves), and ${mistakes} more mistake${mistakes === 1 ? '' : 's'} lost 1.0 to 2.0 pawns.`,
        tone: 'negative',
      });
    }
    if (missedMates > 0) {
      tactics.weaknesses.push({
        title: 'Missed checkmates',
        detail: `${missedMates} move${missedMates === 1 ? '' : 's'} had a forced checkmate available and played another move (n=${classifiedMoves} analyzed moves).`,
        tone: 'negative',
      });
    }
    if (classifiedMoves < 30) {
      tactics.weaknesses.push({
        title: 'Small sample',
        detail: `Only ${classifiedMoves} analyzed move${classifiedMoves === 1 ? '' : 's'} in ${analyzedCount} game${analyzedCount === 1 ? '' : 's'}. Treat these rates as a first look.`,
        tone: 'info',
      });
    }
  } else {
    tactics.weaknesses.push({
      title: 'Engine check pending',
      detail: 'Run background analysis to show blunder rates, missed checkmates and sound sacrifices.',
      tone: 'info',
    });
  }
  return tactics;
}
