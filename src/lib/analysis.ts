import { Chess } from 'chess.js';
import type {
  Color,
  ColorAnalysis,
  GameAnalysis,
  GamePhase,
  MoveAssessment,
  MoveClass,
  PhaseAnalysis,
  StoredGame,
} from '../types';
import {
  clamp,
  moveToUci,
  phaseForPly,
  replayMoves,
  seeGain,
  type ReplayResult,
} from './chess';
import { MOVE_GRADE_THRESHOLDS } from './moveClassification';

export const GAME_PHASES: GamePhase[] = ['opening', 'middlegame', 'endgame'];
export const PHASE_LABEL: Record<GamePhase, string> = {
  opening: 'Opening',
  middlegame: 'Middlegame',
  endgame: 'Endgame',
};

export const ANALYSIS_VERSION = 2;
export const MATE_CP = 10000;

export interface PositionEval {
  /** Centipawns from the side to move's point of view. Mates are near +/-10000. */
  cp: number;
  bestMove: string;
  /** Top engine moves in order, when the evaluator uses MultiPV. */
  topMoves?: string[];
}

export type PositionEvaluator = (fen: string, depth: number) => Promise<PositionEval>;

export interface AnalysisProgress {
  done: number;
  total: number;
}

/**
 * Reckless accuracy calibration. Reckless reports `score cp` from the side to
 * move. The slope and decay below are tuned for Reckless evaluations so the
 * accuracy meter checks each move against the Reckless engine's own numbers.
 */
export const RECKLESS_ACCURACY_CALIBRATION = {
  winSlope: 0.00368208,
  accuracyScale: 103.1668,
  accuracyDecay: 0.04354,
  accuracyFloor: 3.1669,
} as const;

export function winPercentFromCp(cp: number): number {
  const c = clamp(cp, -MATE_CP, MATE_CP);
  return 50 + 50 * (2 / (1 + Math.exp(-RECKLESS_ACCURACY_CALIBRATION.winSlope * c)) - 1);
}

/** Convert an engine score from the side-to-move's view to White's view. */
export function evalForWhite(cpForSideToMove: number, sideToMove: Color): number {
  return sideToMove === 'w' ? cpForSideToMove : -cpForSideToMove;
}

/** White share of the evaluation bar, from a White-POV centipawn score. */
export function evalBarWhitePercent(whiteCp: number): number {
  return 100 / (1 + Math.exp(-clamp(whiteCp, -1000, 1000) / 300));
}

/** Reckless-calibrated move accuracy from the evaluation drop. */
export function moveAccuracy(evalBeforeForMover: number, evalAfterForMover: number): number {
  const drop = winPercentFromCp(evalBeforeForMover) - winPercentFromCp(evalAfterForMover);
  const { accuracyScale, accuracyDecay, accuracyFloor } = RECKLESS_ACCURACY_CALIBRATION;
  const acc = accuracyScale * Math.exp(-accuracyDecay * drop) - accuracyFloor;
  return clamp(acc, 0, 100);
}

/**
 * Reckless move accuracy. If the player plays the move that Reckless finds
 * best, the move gets full credit. Other moves use the Reckless-calibrated
 * evaluation drop.
 */
export function recklessAccuracy(
  evalBeforeForMover: number,
  evalAfterForMover: number,
  isBestRecklessMove: boolean,
): number {
  if (isBestRecklessMove) return 100;
  return moveAccuracy(evalBeforeForMover, evalAfterForMover);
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
  if (cpl <= MOVE_GRADE_THRESHOLDS.inaccuracy) return 'good';
  if (cpl <= MOVE_GRADE_THRESHOLDS.mistake) return 'inaccuracy';
  if (cpl <= MOVE_GRADE_THRESHOLDS.blunder) return 'mistake';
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

function emptyPhaseAnalysis(): PhaseAnalysis {
  return { moves: 0, acpl: 0, accuracy: 0, estElo: null };
}

/** Summarize move quality separately for opening, middlegame and endgame moves. */
export function summarizePhaseAssessments(
  assessments: MoveAssessment[],
  phases: GamePhase[],
): Record<GamePhase, PhaseAnalysis> {
  const buckets: Record<GamePhase, MoveAssessment[]> = { opening: [], middlegame: [], endgame: [] };
  for (let i = 0; i < assessments.length; i++) {
    buckets[phases[i] ?? 'middlegame'].push(assessments[i]);
  }
  const result = {} as Record<GamePhase, PhaseAnalysis>;
  for (const phase of GAME_PHASES) {
    const list = buckets[phase];
    if (!list.length) {
      result[phase] = emptyPhaseAnalysis();
      continue;
    }
    const acpl = list.reduce((sum, a) => sum + a.cpl, 0) / list.length;
    const accuracy = list.reduce((sum, a) => sum + recklessAccuracy(a.evalBefore, a.evalAfter, a.cls === 'best'), 0) / list.length;
    result[phase] = { moves: list.length, acpl, accuracy, estElo: acplToElo(acpl) };
  }
  return result;
}

/**
 * Turn raw engine evaluations for every position into per-move assessments.
 * `evals[i]` is always from the side-to-move's point of view at position i.
 */
export function assessFromEvaluations(
  replay: ReplayResult,
  evals: number[],
  bestMoves: string[],
): {
  assessments: { w: MoveAssessment[]; b: MoveAssessment[] };
  summary: { w: ColorAnalysis; b: ColorAnalysis };
  phases: { w: Record<GamePhase, PhaseAnalysis>; b: Record<GamePhase, PhaseAnalysis> };
} {
  const assessments: { w: MoveAssessment[]; b: MoveAssessment[] } = { w: [], b: [] };
  const accuracies: { w: number[]; b: number[] } = { w: [], b: [] };
  const movePhases: { w: GamePhase[]; b: GamePhase[] } = { w: [], b: [] };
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
    accuracies[color].push(recklessAccuracy(evalBefore, evalAfter, isBest));
    movePhases[color].push(phaseForPly(replay.positions[i] ?? replay.startFen, i));
  }
  return {
    assessments,
    summary: { w: summarize(assessments.w, accuracies.w), b: summarize(assessments.b, accuracies.b) },
    phases: {
      w: summarizePhaseAssessments(assessments.w, movePhases.w),
      b: summarizePhaseAssessments(assessments.b, movePhases.b),
    },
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
  const topMoves: string[][] = [];
  const total = n + 1;
  for (let i = 0; i <= n; i++) {
    if (options.signal?.aborted) throw abortError();
    const fen = replay.positions[i];
    const isFinal = i === n;
    if (isFinal && replay.moves.length && replay.moves[n - 1].san.endsWith('#')) {
      evals.push(-MATE_CP);
      bestMoves.push('');
      topMoves.push([]);
    } else if (isFinal && isStalemateFen(fen)) {
      evals.push(0);
      bestMoves.push('');
      topMoves.push([]);
    } else {
      const result = await evaluate(fen, depth);
      if (options.signal?.aborted) throw abortError();
      evals.push(clamp(Math.round(result.cp), -MATE_CP, MATE_CP));
      const best = result.bestMove === '(none)' ? '' : result.bestMove;
      bestMoves.push(best);
      const ranked = (result.topMoves ?? (best ? [best] : [])).filter((uci) => uci && uci !== '(none)');
      topMoves.push([...new Set(ranked)].slice(0, 5));
    }
    options.onProgress?.({ done: i + 1, total });
  }
  const { assessments, summary, phases } = assessFromEvaluations(replay, evals, bestMoves);
  return {
    version: ANALYSIS_VERSION,
    depth,
    analyzedAt: Date.now(),
    evals,
    bestMoves,
    topMoves,
    assessments,
    summary,
    phases,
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

export interface PhaseEloSummary {
  elo: number | null;
  accuracy: number | null;
  acpl: number | null;
  moves: number;
  games: number;
}

export type PhaseEloMap = Record<GamePhase, PhaseEloSummary>;

export interface GameEloSummary {
  elo: number;
  accuracy: number;
  acpl: number;
  games: number;
  stdev: number;
  avgMoves: number;
  phases: PhaseEloMap;
}

export interface WeightedEloSummary {
  elo: number;
  accuracy: number;
  acpl: number;
  games: number;
  weight: number;
  phases: PhaseEloMap;
}

export function emptyPhaseEloMap(): PhaseEloMap {
  return {
    opening: { elo: null, accuracy: null, acpl: null, moves: 0, games: 0 },
    middlegame: { elo: null, accuracy: null, acpl: null, moves: 0, games: 0 },
    endgame: { elo: null, accuracy: null, acpl: null, moves: 0, games: 0 },
  };
}

type PhaseBucket = { weight: number; accWeight: number; elo: number; acc: number; acpl: number; moves: number; games: number };

function emptyPhaseBuckets(): Record<GamePhase, PhaseBucket> {
  return {
    opening: { weight: 0, accWeight: 0, elo: 0, acc: 0, acpl: 0, moves: 0, games: 0 },
    middlegame: { weight: 0, accWeight: 0, elo: 0, acc: 0, acpl: 0, moves: 0, games: 0 },
    endgame: { weight: 0, accWeight: 0, elo: 0, acc: 0, acpl: 0, moves: 0, games: 0 },
  };
}

function finishPhaseBuckets(buckets: Record<GamePhase, PhaseBucket>): PhaseEloMap {
  const result = emptyPhaseEloMap();
  for (const phase of GAME_PHASES) {
    const b = buckets[phase];
    result[phase] = {
      elo: b.weight > 0 ? b.elo / b.weight : null,
      accuracy: b.accWeight > 0 ? b.acc / b.accWeight : null,
      acpl: b.accWeight > 0 ? b.acpl / b.accWeight : null,
      moves: b.moves,
      games: b.games,
    };
  }
  return result;
}

const phaseCache = new WeakMap<GameAnalysis, { w: Record<GamePhase, PhaseAnalysis>; b: Record<GamePhase, PhaseAnalysis> } | null>();

/** Use stored phase summaries, or rebuild them for analyses saved before phases existed. */
function phaseAnalysesForGame(game: StoredGame): { w: Record<GamePhase, PhaseAnalysis>; b: Record<GamePhase, PhaseAnalysis> } | null {
  const analysis = game.analysis;
  if (!analysis) return null;
  if (analysis.phases) return analysis.phases;
  if (phaseCache.has(analysis)) return phaseCache.get(analysis) ?? null;
  const aw = analysis.assessments?.w ?? [];
  const ab = analysis.assessments?.b ?? [];
  if (!aw.length && !ab.length) {
    phaseCache.set(analysis, null);
    return null;
  }
  try {
    const replay = replayMoves(game.moves, game.startFen);
    const phasesFor = (list: MoveAssessment[]) =>
      list.map((a) => phaseForPly(replay.positions[a.ply] ?? replay.startFen, a.ply));
    const built = {
      w: summarizePhaseAssessments(aw, phasesFor(aw)),
      b: summarizePhaseAssessments(ab, phasesFor(ab)),
    };
    phaseCache.set(analysis, built);
    return built;
  } catch {
    phaseCache.set(analysis, null);
    return null;
  }
}

function addPhase(
  bucket: PhaseBucket,
  item: PhaseAnalysis,
  weight: number,
): void {
  if (item.moves <= 0 || item.estElo === null || !(weight > 0)) return;
  bucket.weight += weight;
  bucket.elo += item.estElo * weight;
  bucket.moves += item.moves;
  bucket.games += 1;
  if (item.acpl !== null) {
    bucket.accWeight += weight;
    bucket.acc += item.accuracy * weight;
    bucket.acpl += item.acpl * weight;
  }
}

/**
 * Average each analyzed game's performance equally. No account rating,
 * opponent rating, or game date enters this calculation. Opening, middlegame
 * and endgame Elo use only moves that belong to that phase.
 */
export function summarizeGameElo(games: StoredGame[], color?: 'all' | 'w' | 'b'): GameEloSummary | null {
  const estimates: number[] = [];
  const accs: number[] = [];
  const acpls: number[] = [];
  const moves: number[] = [];
  const phaseBuckets = emptyPhaseBuckets();
  for (const game of games) {
    if (color && color !== 'all' && game.playerColor !== color) continue;
    const summary = game.analysis?.summary[game.playerColor];
    if (!summary || summary.moves === 0) continue;
    estimates.push(summary.estElo);
    accs.push(summary.accuracy);
    acpls.push(summary.acpl);
    moves.push(summary.moves);
    const phases = phaseAnalysesForGame(game);
    if (phases) {
      const side = phases[game.playerColor];
      for (const phase of GAME_PHASES) addPhase(phaseBuckets[phase], side[phase], 1);
    }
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
    phases: finishPhaseBuckets(phaseBuckets),
  };
}

export interface WeightedGameLike {
  game: StoredGame;
  weight: number;
}

/** Weighted version for blended bots: each selected game is weighted by the blend formula. */
export function summarizeWeightedElo(items: WeightedGameLike[]): WeightedEloSummary | null {
  let wSum = 0;
  let elo = 0;
  let acc = 0;
  let acpl = 0;
  let games = 0;
  const phaseBuckets = emptyPhaseBuckets();
  for (const { game, weight } of items) {
    const summary = game.analysis?.summary[game.playerColor];
    if (!summary || summary.moves === 0 || !(weight > 0)) continue;
    wSum += weight;
    elo += summary.estElo * weight;
    acc += summary.accuracy * weight;
    acpl += summary.acpl * weight;
    games++;
    const phases = phaseAnalysesForGame(game);
    if (phases) {
      const side = phases[game.playerColor];
      for (const phase of GAME_PHASES) addPhase(phaseBuckets[phase], side[phase], weight);
    }
  }
  if (!wSum) return null;
  return {
    elo: elo / wSum,
    accuracy: acc / wSum,
    acpl: acpl / wSum,
    games,
    weight: wSum,
    phases: finishPhaseBuckets(phaseBuckets),
  };
}
