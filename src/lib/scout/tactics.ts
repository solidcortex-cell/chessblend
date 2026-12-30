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
      brilliantExamples: brilliants.sort((a, b) => (b.date || 0) - (a.date || 0)).slice(0, 12),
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
        title: 'Engine-verified brilliance',
        detail: `${brilliantMoves} brilliant move${brilliantMoves === 1 ? '' : 's'} (${per100(brilliantMoves).toFixed(1)} per 100 analyzed moves): a sound sacrifice that keeps a winning Stockfish evaluation (n=${classifiedMoves} moves, ${analyzedCount} games).`,
        tone: 'positive',
      });
    }
    if (bestMoveRate !== null && bestMoveRate >= 0.35) {
      tactics.strengths.push({
        title: 'Finds the top move',
        detail: `Matches Stockfish's first choice on ${(bestMoveRate * 100).toFixed(0)}% of analyzed moves (n=${classifiedMoves}).`,
        tone: 'positive',
      });
    }
    if (scanTotals.forks + scanTotals.pins + scanTotals.skewers > 0 && playerMovesAll > 0) {
      const rate = (100 * (scanTotals.forks + scanTotals.pins + scanTotals.skewers)) / playerMovesAll;
      if (rate >= 2.5) {
        tactics.strengths.push({
          title: 'Creates tactical motifs',
          detail: `${rate.toFixed(1)} new forks, pins or skewers per 100 player moves (${scanTotals.forks + scanTotals.pins + scanTotals.skewers} in ${playerMovesAll}).`,
          tone: 'positive',
        });
      }
    }
    if (blunderRate !== null && blunderRate >= 0.05) {
      tactics.weaknesses.push({
        title: 'Blunders under tactical load',
        detail: `${(blunderRate * 100).toFixed(1)}% of analyzed moves lost 250+ centipawns (${blunders} of ${classifiedMoves}); mistakes add ${mistakes} more.`,
        tone: 'negative',
      });
    }
    if (missedMates > 0) {
      tactics.weaknesses.push({
        title: 'Misses forced mates',
        detail: `${missedMates} move${missedMates === 1 ? '' : 's'} where a forced mate was available and a different move was played (n=${classifiedMoves} analyzed moves).`,
        tone: 'negative',
      });
    }
    if (bestMoveRate !== null && bestMoveRate < 0.15) {
      tactics.weaknesses.push({
        title: 'Rarely plays the engine\'s first choice',
        detail: `Stockfish's top move was played on ${(bestMoveRate * 100).toFixed(0)}% of analyzed moves (n=${classifiedMoves}).`,
        tone: 'negative',
      });
    }
  } else {
    tactics.weaknesses.push({
      title: 'Engine check pending',
      detail: 'Run background analysis to populate blunder rates, missed mates and engine-verified brilliant moves.',
      tone: 'info',
    });
  }
  return tactics;
}
