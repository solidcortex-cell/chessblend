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
      description: 'How often the player captures, checks or pushes a pawn to the 5th rank or beyond. Scaled from 0 to 100.',
      explanation:
        level(aggressionValue) === 'unknown'
          ? 'Not enough replayed moves to measure aggression yet.'
          : level(aggressionValue) === 'high'
            ? 'High score: the player often chooses captures, checks and pawn advances.'
            : level(aggressionValue) === 'medium'
              ? 'Middle score: the player mixes forcing moves with quieter moves.'
              : 'Low score: the player rarely forces the game with captures, checks or pawn advances.',
      sample: `${scanTotals.captures} captures, ${scanTotals.checks} checks, ${scanTotals.advancedPawnMoves} advanced pawn moves in ${playerMovesAll} player moves`,
    },
    {
      key: 'tactics',
      label: 'Tactical play',
      value: tacticsValue,
      description: 'How often the player creates a new fork, pin or skewer. This counts moves, not how well the tactic was calculated.',
      explanation:
        level(tacticsValue) === 'unknown'
          ? 'Not enough replayed moves to measure tactical play yet.'
          : level(tacticsValue) === 'high'
            ? 'High score: the player often creates new forks, pins or skewers.'
            : level(tacticsValue) === 'medium'
              ? 'Middle score: the player finds some new forks, pins or skewers.'
              : 'Low score: the player rarely creates a new fork, pin or skewer in these games.',
      sample: `${scanTotals.forks} forks, ${scanTotals.pins} new pins, ${scanTotals.skewers} new skewers in ${playerMovesAll} player moves`,
    },
    {
      key: 'consistency',
      label: 'Consistency',
      value: consistencyValue,
      description: 'Combines the score rate and the share of analyzed moves that are blunders. Without engine analysis, it uses only the score rate.',
      explanation:
        level(consistencyValue) === 'high'
          ? classifiedMoves > 0
            ? 'High score: results are steady and blunders are rare in this sample.'
            : 'High score: results are steady in this sample. Run engine analysis to add the blunder check.'
          : level(consistencyValue) === 'medium'
            ? classifiedMoves > 0
              ? 'Middle score: results are fair, with some blunders or score swings.'
              : 'Middle score: results are fair in this sample. Run engine analysis to add the blunder check.'
            : classifiedMoves > 0
              ? 'Low score: results swing and blunders are common in this sample.'
              : 'Low score: results are weak in this sample. Run engine analysis to add the blunder check.',
      sample: classifiedMoves > 0 ? `${classifiedMoves} analyzed player moves; score ${scorePct.toFixed(0)}%` : `Score only: ${totalGames} games (run analysis for the blunder part)`,
    },
    {
      key: 'endgame',
      label: 'Endgame frequency',
      value: endgameValue,
      description: 'How many of the player’s moves happen after the position becomes an endgame, scaled from 0 to 100.',
      explanation:
        level(endgameValue) === 'unknown'
          ? 'Not enough replayed moves to measure endgame frequency yet.'
          : level(endgameValue) === 'high'
            ? 'High score: many moves come in endgames, so expect long games.'
            : level(endgameValue) === 'medium'
              ? 'Middle score: some games reach an endgame and others finish earlier.'
              : 'Low score: most games finish before an endgame.',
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
  const castleTotal = castleOutcome.kingside + castleOutcome.queenside + castleOutcome.none;
  const castlePct = pct(castleOutcome.kingside, Math.max(1, castleTotal));
  const mating = [...scanTotals.matingPatterns.entries()].sort((a, b) => b[1] - a[1]);
  const tendencies = [
    {
      label: 'Castling',
      value: castleTotal > 0 && castlePct !== null ? `${castlePct.toFixed(0)}% kingside` : '—',
      detail: `${castleOutcome.kingside} kingside, ${castleOutcome.queenside} queenside, ${castleOutcome.none} games without castling (n=${castleTotal}).`,
    },
    {
      label: 'Most-moved piece',
      value: topPiece ? `${pieceLabels[topPiece[0]] ?? topPiece[0]} · ${(100 * topPiece[1]) / Math.max(1, playerMovesAll) < 1 ? '<1' : ((100 * topPiece[1]) / Math.max(1, playerMovesAll)).toFixed(0)}%` : '—',
      detail: topPiece
        ? `${topPiece[1]} of ${playerMovesAll} player moves were made by this piece type. Next: ${piecePrefs.slice(1, 3).map(([k, v]) => `${pieceLabels[k] ?? k} ${((100 * v) / Math.max(1, playerMovesAll)).toFixed(0)}%`).join(', ') || 'none'}.`
        : 'No moves replayed.',
    },
    {
      label: 'Early queen moves',
      value: `${scanTotals.earlyQueenMoves}`,
      detail: `Queen moves on the player’s first six turns (promotions not counted): ${scanTotals.earlyQueenMoves} in ${playerMovesAll} player moves. An early queen is not always wrong, but it can lose time.`,
    },
    {
      label: 'Promotions',
      value: `${scanTotals.promotions}`,
      detail: `Pawns promoted to a queen, rook, bishop or knight across the sample.`,
    },
    {
      label: 'Mating patterns',
      value: mating[0]?.[0] ?? 'None',
      detail: mating.length ? mating.map(([k, v]) => `${k}: ${v}`).join(' · ') : 'No checkmates delivered by the player in this sample.',
    },
  ];
  return tendencies;
}
