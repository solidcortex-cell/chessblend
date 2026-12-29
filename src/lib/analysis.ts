import { Chess } from 'chess.js';
import type {
  Color,
  ColorAnalysis,
  GameAnalysis,
  MoveAssessment,
  MoveClass,
  StoredGame,
} from '../types';
import {
  clamp,
  moveToUci,
  replayMoves,
  seeGain,
  type ReplayResult,
} from './chess';

export const ANALYSIS_VERSION = 2;
export const MATE_CP = 10000;

export interface PositionEval {
  /** Centipawns from the side to move's point of view. Mates are near +/-10000. */
  cp: number;
  bestMove: string;
}

export type PositionEvaluator = (fen: string, depth: number) => Promise<PositionEval>;

export interface AnalysisProgress {
  done: number;
  total: number;
}

export function winPercentFromCp(cp: number): number {
  const c = clamp(cp, -MATE_CP, MATE_CP);
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

/** Convert an engine score from the side-to-move's view to White's view. */
export function evalForWhite(cpForSideToMove: number, sideToMove: Color): number {
  return sideToMove === 'w' ? cpForSideToMove : -cpForSideToMove;
}

/** White share of the evaluation bar, from a White-POV centipawn score. */
export function evalBarWhitePercent(whiteCp: number): number {
  return 100 / (1 + Math.exp(-clamp(whiteCp, -1000, 1000) / 300));
}

/** Lichess move-accuracy formula, applied to one move. */
export function moveAccuracy(evalBeforeForMover: number, evalAfterForMover: number): number {
  const drop = winPercentFromCp(evalBeforeForMover) - winPercentFromCp(evalAfterForMover);
  const acc = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return clamp(acc, 0, 100);
}

/**
 * ACPL -> estimated Elo. A game's average centipawn loss (per-move CPL capped
 * at 1000) is mapped with a smooth exponential curve, then rounded to 50.
 * Source curve: mouseslip.com/methodology (2900 * exp(-CPL / 100), floor 400).
 * It is a rough move-quality estimate, not an official rating.
 */
export function acplToElo(acpl: number): number {
  const raw = 2900 * Math.exp(-Math.max(0, acpl) / 100);
  return clamp(Math.round(raw / 50) * 50, 400, 2900);
}

export function classifyMove(cpl: number, isBest: boolean): MoveClass {
  if (isBest) return 'best';
  if (cpl <= 20) return 'excellent';
  if (cpl <= 50) return 'good';
  if (cpl <= 100) return 'inaccuracy';
  if (cpl <= 250) return 'mistake';
  return 'blunder';
}

function emptyColorSummary(): ColorAnalysis {
  return {
    moves: 0,
    acpl: 0,
    accuracy: 0,
    estElo: 400,
    blunders: 0,
    mistakes: 0,
    inaccuracies: 0,
    brilliants: 0,
    bestMoves: 0,
  };
}

function summarize(assessments: MoveAssessment[], accuracies: number[]): ColorAnalysis {
  if (!assessments.length) return emptyColorSummary();
  const n = assessments.length;
  const acpl = assessments.reduce((sum, a) => sum + a.cpl, 0) / n;
  const accuracy = accuracies.reduce((sum, a) => sum + a, 0) / Math.max(1, accuracies.length);
  return {
    moves: n,
    acpl,
    accuracy,
    estElo: acplToElo(acpl),
    blunders: assessments.filter((a) => a.cls === 'blunder').length,
    mistakes: assessments.filter((a) => a.cls === 'mistake').length,
    inaccuracies: assessments.filter((a) => a.cls === 'inaccuracy').length,
    brilliants: assessments.filter((a) => a.cls === 'brilliant').length,
    bestMoves: assessments.filter((a) => a.cls === 'best').length,
  };
}

/**
 * Turn raw engine evaluations for every position into per-move assessments.
 * `evals[i]` is always from the side-to-move's point of view at position i.
 */
export function assessFromEvaluations(
  replay: ReplayResult,
  evals: number[],
  bestMoves: string[],
): { assessments: { w: MoveAssessment[]; b: MoveAssessment[] }; summary: { w: ColorAnalysis; b: ColorAnalysis } } {
  const assessments: { w: MoveAssessment[]; b: MoveAssessment[] } = { w: [], b: [] };
  const accuracies: { w: number[]; b: number[] } = { w: [], b: [] };
  const n = replay.moves.length;
  for (let i = 0; i < n; i++) {
    const move = replay.moves[i];
    const color: Color = move.color;
    const uci = moveToUci(move);
    const evalBefore = evals[i] ?? 0;
    const evalAfter = -(evals[i + 1] ?? 0); // convert opponent POV to mover POV
    const cpl = clamp(evalBefore - evalAfter, 0, 1000);
    const isBest = (bestMoves[i] ?? '') === uci;
    let cls = classifyMove(cpl, isBest);
    const isMate = (replay.moves[n - 1]?.san ?? '').endsWith('#');
    // seeGain is measured in pawns (piece values: pawn 1, knight/bishop 3, rook 5, queen 9).
    // A sacrifice gives at least 1.5 pawns of material; 150 centipawns was the old unit mismatch.
    const sacrifice =
      !(isMate && i === n - 1) &&
      seeGain(replay.positions[i + 1], move.to) >= 1.5;
    if (sacrifice && cpl <= 20 && evalAfter >= 100) cls = 'brilliant';
    assessments[color].push({
      ply: i,
      uci,
      san: move.san,
      cpl,
      cls,
      evalBefore,
      evalAfter,
      sacrifice,
    });
    accuracies[color].push(moveAccuracy(evalBefore, evalAfter));
  }
  return {
    assessments,
    summary: { w: summarize(assessments.w, accuracies.w), b: summarize(assessments.b, accuracies.b) },
  };
}

function abortError(): Error {
  const e = new Error('Analysis cancelled.');
  e.name = 'AbortError';
  return e;
}

/** Analyze every position of a game with the supplied engine function. */
export async function analyzeGame(
  game: StoredGame,
  depth: number,
  evaluate: PositionEvaluator,
  options: { onProgress?: (progress: AnalysisProgress) => void; signal?: AbortSignal } = {},
): Promise<GameAnalysis> {
  const replay = replayMoves(game.moves, game.startFen);
  const n = replay.moves.length;
  const evals: number[] = [];
  const bestMoves: string[] = [];
  const total = n + 1;
  for (let i = 0; i <= n; i++) {
    if (options.signal?.aborted) throw abortError();
    const fen = replay.positions[i];
    const isFinal = i === n;
    if (isFinal && replay.moves.length && replay.moves[n - 1].san.endsWith('#')) {
      evals.push(-MATE_CP);
      bestMoves.push('');
    } else if (isFinal && isStalemateFen(fen)) {
      evals.push(0);
      bestMoves.push('');
    } else {
      const result = await evaluate(fen, depth);
      if (options.signal?.aborted) throw abortError();
      evals.push(clamp(Math.round(result.cp), -MATE_CP, MATE_CP));
      bestMoves.push(result.bestMove === '(none)' ? '' : result.bestMove);
    }
    options.onProgress?.({ done: i + 1, total });
  }
  const { assessments, summary } = assessFromEvaluations(replay, evals, bestMoves);
  return {
    version: ANALYSIS_VERSION,
    depth,
    analyzedAt: Date.now(),
    evals,
    bestMoves,
    assessments,
    summary,
  };
}

function isStalemateFen(fen: string): boolean {
  try {
    const chess = new Chess(fen);
    return chess.isStalemate() || chess.isInsufficientMaterial();
  } catch {
    return false;
  }
}

export function analysisMatches(analysis: GameAnalysis | undefined, depth: number): boolean {
  return !!analysis && analysis.version === ANALYSIS_VERSION && analysis.depth >= depth;
}

/** Estimated performance in one analyzed game for the imported player. */
export function gameEstElo(game: StoredGame): number | null {
  const summary = game.analysis?.summary[game.playerColor];
  if (!summary || summary.moves === 0) return null;
  return summary.estElo;
}

export interface GameEloSummary {
  elo: number;
  accuracy: number;
  acpl: number;
  games: number;
  stdev: number;
  avgMoves: number;
}

/**
 * Average each analyzed game's performance equally. No account rating,
 * opponent rating, or game date enters this calculation.
 */
export function summarizeGameElo(games: StoredGame[], color?: 'all' | 'w' | 'b'): GameEloSummary | null {
  const estimates: number[] = [];
  const accs: number[] = [];
  const acpls: number[] = [];
  const moves: number[] = [];
  for (const game of games) {
    if (color && color !== 'all' && game.playerColor !== color) continue;
    const summary = game.analysis?.summary[game.playerColor];
    if (!summary || summary.moves === 0) continue;
    estimates.push(summary.estElo);
    accs.push(summary.accuracy);
    acpls.push(summary.acpl);
    moves.push(summary.moves);
  }
  if (!estimates.length) return null;
  const mean = estimates.reduce((s, v) => s + v, 0) / estimates.length;
  const variance = estimates.reduce((s, v) => s + (v - mean) ** 2, 0) / estimates.length;
  return {
    elo: mean,
    accuracy: accs.reduce((s, v) => s + v, 0) / accs.length,
    acpl: acpls.reduce((s, v) => s + v, 0) / acpls.length,
    games: estimates.length,
    stdev: Math.sqrt(variance),
    avgMoves: moves.reduce((s, v) => s + v, 0) / moves.length,
  };
}

export interface WeightedGameLike {
  game: StoredGame;
  weight: number;
}

/** Weighted version for blended bots: each selected game is weighted by the blend formula. */
export function summarizeWeightedElo(items: WeightedGameLike[]): { elo: number; accuracy: number; acpl: number; games: number; weight: number } | null {
  let wSum = 0;
  let elo = 0;
  let acc = 0;
  let acpl = 0;
  let games = 0;
  for (const { game, weight } of items) {
    const summary = game.analysis?.summary[game.playerColor];
    if (!summary || summary.moves === 0 || !(weight > 0)) continue;
    wSum += weight;
    elo += summary.estElo * weight;
    acc += summary.accuracy * weight;
    acpl += summary.acpl * weight;
    games++;
  }
  if (!wSum) return null;
  return { elo: elo / wSum, accuracy: acc / wSum, acpl: acpl / wSum, games, weight: wSum };
}
