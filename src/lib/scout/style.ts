import { clamp } from '../chess';
import type { ScanResult } from './gameScan';
import { pct } from './gameScan';
import type { EndgameStats, StyleIndex } from './types';

export function buildStyle(input: {
  scanTotals: ScanResult;
  scorePct: number;
  totalGames: number;
  classifiedMoves: number;
  blunderRate: number | null;
  endgame: EndgameStats;
}): StyleIndex[] {
  const { scanTotals, scorePct, totalGames, classifiedMoves, blunderRate, endgame } = input;
  const playerMovesAll = scanTotals.playerMoves;
  const shareOfMoves = (n: number) => (playerMovesAll > 0 ? n / playerMovesAll : 0);
  const aggressionValue =
    playerMovesAll > 0
      ? Math.round(clamp((shareOfMoves(scanTotals.captures) / 0.2) * 0.35 + (shareOfMoves(scanTotals.checks) / 0.1) * 0.35 + (shareOfMoves(scanTotals.advancedPawnMoves) / 0.12) * 0.3, 0, 1) * 100)
      : null;
  const tacticsValue =
    playerMovesAll > 0
      ? Math.round(clamp(shareOfMoves(scanTotals.forks + scanTotals.pins + scanTotals.skewers) / 0.06, 0, 1) * 100)
      : null;
  const consistencyValue =
    classifiedMoves > 0
      ? Math.round(clamp(0.5 * (scorePct / 100) + 0.5 * (1 - (blunderRate ?? 0) / 0.06), 0, 1) * 100)
      : Math.round(clamp(scorePct / 100, 0, 1) * 100);
  const endgameValue = playerMovesAll > 0 ? Math.round(clamp(scanTotals.endgamePlayerMoves / playerMovesAll / 0.35, 0, 1) * 100) : null;
  const level = (value: number | null): 'high' | 'medium' | 'low' | 'unknown' =>
    value === null ? 'unknown' : value >= 67 ? 'high' : value >= 34 ? 'medium' : 'low';
  const style: StyleIndex[] = [
    {
      key: 'aggression',
      label: 'Aggression',
      value: aggressionValue,
      description: 'Captures, checks and advanced pawn moves per player move, scaled to 0-100.',
      explanation:
        level(aggressionValue) === 'unknown'
          ? 'Not enough replayed moves to measure aggression yet.'
          : level(aggressionValue) === 'high'
            ? 'High aggression: this player attacks often with captures, checks and pawn advances.'
            : level(aggressionValue) === 'medium'
              ? 'Moderate aggression: this player mixes attacking moves with quieter, positional play.'
              : 'Low aggression: this player rarely forces the game with captures, checks or pawn advances.',
      sample: `${scanTotals.captures} captures, ${scanTotals.checks} checks, ${scanTotals.advancedPawnMoves} advanced pawn moves in ${playerMovesAll} player moves`,
    },
    {
      key: 'tactics',
      label: 'Tacticality',
      value: tacticsValue,
      description: 'New forks, pins and skewers created per player move, scaled to 0-100.',
      explanation:
        level(tacticsValue) === 'unknown'
          ? 'Not enough replayed moves to measure tacticality yet.'
          : level(tacticsValue) === 'high'
            ? 'High tacticality: this player often creates forks, pins and skewers.'
            : level(tacticsValue) === 'medium'
              ? 'Moderate tacticality: this player creates some tactical motifs, but not in every game.'
              : 'Low tacticality: this player rarely creates new forks, pins or skewers.',
      sample: `${scanTotals.forks} forks, ${scanTotals.pins} new pins, ${scanTotals.skewers} new skewers in ${playerMovesAll} player moves`,
    },
    {
      key: 'consistency',
      label: 'Consistency',
      value: consistencyValue,
      description: 'Combines score rate with avoidance of engine-classified blunders. Without engine analysis it falls back to score rate only.',
      explanation:
        level(consistencyValue) === 'high'
          ? classifiedMoves > 0
            ? 'High consistency: results are steady and blunders are rare.'
            : 'High consistency: results are steady in this sample. Run engine analysis to add the blunder check.'
          : level(consistencyValue) === 'medium'
            ? classifiedMoves > 0
              ? 'Moderate consistency: results are fair, with some blunders or score swings.'
              : 'Moderate consistency: results are fair in this sample. Run engine analysis to add the blunder check.'
            : classifiedMoves > 0
              ? 'Low consistency: results swing and blunders are common in this sample.'
              : 'Low consistency: results are weak in this sample. Run engine analysis to add the blunder check.',
      sample: classifiedMoves > 0 ? `${classifiedMoves} analyzed player moves; score ${scorePct.toFixed(0)}%` : `Score only: ${totalGames} games (run analysis for the blunder component)`,
    },
    {
      key: 'endgame',
      label: 'Endgame frequency',
      value: endgameValue,
      description: 'Share of the player\'s moves played after the position became an endgame (13 or fewer non-pawn points), scaled to 0-100.',
      explanation:
        level(endgameValue) === 'unknown'
          ? 'Not enough replayed moves to measure endgame frequency yet.'
          : level(endgameValue) === 'high'
            ? 'High endgame frequency: many of this player\'s moves come in endgames, so expect long games.'
            : level(endgameValue) === 'medium'
              ? 'Moderate endgame frequency: some games reach an endgame, while others finish earlier.'
              : 'Low endgame frequency: most games finish before an endgame.',
      sample: `${scanTotals.endgamePlayerMoves} of ${playerMovesAll} player moves came in endgames; ${endgame.games} games reached one`,
    },
  ];
  return style;
}

export function buildTendencies(input: {
  scanTotals: ScanResult;
  castleOutcome: { kingside: number; queenside: number; none: number };
  playerMovesAll: number;
}): { label: string; value: string; detail: string }[] {
  const { scanTotals, castleOutcome, playerMovesAll } = input;
  const piecePrefs = Object.entries(scanTotals.pieceMoveCounts).sort((a, b) => b[1] - a[1]);
  const pieceLabels: Record<string, string> = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
  const topPiece = piecePrefs[0];
  const tendencies = [
    {
      label: 'Castling',
      value: `${pct(castleOutcome.kingside, Math.max(1, castleOutcome.kingside + castleOutcome.queenside + castleOutcome.none))?.toFixed(0) ?? '0'}% short`,
      detail: `${castleOutcome.kingside} kingside, ${castleOutcome.queenside} queenside, ${castleOutcome.none} games without castling (n=${castleOutcome.kingside + castleOutcome.queenside + castleOutcome.none}).`,
    },
    {
      label: 'Most-moved piece',
      value: topPiece ? `${pieceLabels[topPiece[0]] ?? topPiece[0]} · ${(100 * topPiece[1]) / Math.max(1, playerMovesAll) < 1 ? '<1' : ((100 * topPiece[1]) / Math.max(1, playerMovesAll)).toFixed(0)}%` : '—',
      detail: topPiece
        ? `${topPiece[1]} of ${playerMovesAll} player moves were made by this piece type. Next: ${piecePrefs.slice(1, 3).map(([k, v]) => `${pieceLabels[k] ?? k} ${((100 * v) / Math.max(1, playerMovesAll)).toFixed(0)}%`).join(', ') || 'none'}.`
        : 'No moves replayed.',
    },
    {
      label: 'Early queen development',
      value: `${scanTotals.earlyQueenMoves}`,
      detail: `Queen moves on the player's first six turns (not promotions): ${scanTotals.earlyQueenMoves} in ${playerMovesAll} player moves.`,
    },
    {
      label: 'Promotions',
      value: `${scanTotals.promotions}`,
      detail: `Pawns promoted across all games in the sample. Promotions are counted from legal moves, not from ratings.`,
    },
    {
      label: 'Mating patterns',
      value: [...scanTotals.matingPatterns.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'None delivered',
      detail: [...scanTotals.matingPatterns.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join(' · ') || 'No checkmates delivered by the player in this sample.',
    },
  ];
  return tendencies;
}
