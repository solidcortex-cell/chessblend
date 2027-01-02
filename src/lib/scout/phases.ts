import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color, GamePhase, GameResult, MoveAssessment, MoveClass, StoredGame } from '../../types';
import { GAME_PHASES, PHASE_LABEL, acplToElo, recklessAccuracy } from '../analysis';
import { PIECE_NAMES, PIECE_VALUES, formatEval, phaseForPly, scoreOf, seeGain, uciToMove } from '../chess';
import { openingFamily } from '../openings';
import { average, pct, pinSkewers } from './gameScan';
import type {
  PhaseAggression,
  PhaseBlindSpot,
  PhaseDepth,
  PhaseEvidence,
  PhaseFinding,
  PhaseMotif,
  PhaseReport,
  PhaseStats,
  PhaseTactics,
} from './types';

const MOTIF_DEFS = [
  { key: 'fork', label: 'Fork' },
  { key: 'pin', label: 'Pin' },
  { key: 'skewer', label: 'Skewer' },
  { key: 'discovered-attack', label: 'Discovered attack' },
  { key: 'sacrifice', label: 'Sacrifice' },
  { key: 'checkmate', label: 'Checkmate' },
] as const;

const BLIND_SPOT_DEFS: Record<string, { label: string; detail: string }> = {
  'back-rank': {
    label: 'Back-rank mate',
    detail: 'Lost a game to a checkmate by a rook or queen while the king stayed on its home rank.',
  },
  'knight-fork': {
    label: 'Knight fork',
    detail: 'Allowed an opponent knight fork after a move graded mistake or blunder for the player.',
  },
  'pinned-piece': {
    label: 'Pinned-piece error',
    detail: 'Made a mistake or blunder while one of the player’s pieces was pinned.',
  },
  'hanging-piece': {
    label: 'Hanging piece',
    detail: 'Made a mistake or blunder, then the opponent won at least 2.00 pawns with a capture.',
  },
  'missed-mate': {
    label: 'Missed mate',
    detail: 'Had a forced mate and played a move that let the mate go.',
  },
};

const GRADE_LABEL: Record<MoveClass, string> = {
  brilliant: 'Brilliant',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

function formatPawns(cp: number): string {
  return `${(cp / 100).toFixed(2)}`;
}

/** Label for a 0-based ply, e.g. "12. Nf3" or "12... Nf3". */
function labelForPly(ply0: number, san: string): string {
  const moveNumber = Math.floor(ply0 / 2) + 1;
  return ply0 % 2 === 0 ? `${moveNumber}. ${san}` : `${moveNumber}... ${san}`;
}

const EXAMPLE_LIMIT = 12;
const byCplDesc = (a: PhaseEvidence, b: PhaseEvidence) => b.cpl - a.cpl;
const byCplAsc = (a: PhaseEvidence, b: PhaseEvidence) => a.cpl - b.cpl || b.evalAfter - a.evalAfter;

/** Keep a bounded list of the best examples so large samples do not grow memory. */
function addExample(
  list: PhaseEvidence[],
  item: PhaseEvidence,
  compare: (a: PhaseEvidence, b: PhaseEvidence) => number,
): void {
  list.push(item);
  if (list.length > EXAMPLE_LIMIT * 2) {
    list.sort(compare);
    list.length = EXAMPLE_LIMIT;
  }
}

function otherColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

/** Attacked valuable enemy pieces (knight value or more, no pawns or king) and their attackers. */
function valuableAttackMap(chess: Chess, attackerColor: Color): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color === attackerColor || sq.type === 'p' || sq.type === 'k') continue;
      const attackers = chess.attackers(sq.square, attackerColor);
      if (attackers.length) map.set(sq.square, new Set<string>(attackers));
    }
  }
  return map;
}

function hasFork(afterMap: Map<string, Set<string>>, chessAfter: Chess, movedTo: Square, movedValue: number): boolean {
  let count = 0;
  let total = 0;
  for (const [square, attackers] of afterMap) {
    if (!attackers.has(movedTo)) continue;
    const piece = chessAfter.get(square as Square);
    if (!piece || piece.type === 'k' || piece.type === 'p') continue;
    count++;
    total += PIECE_VALUES[piece.type as PieceSymbol];
  }
  return count >= 2 && total >= movedValue;
}

function hasNewThreat(beforeMap: Map<string, Set<string>>, afterMap: Map<string, Set<string>>, movedFrom: Square, movedTo: Square): boolean {
  for (const [square, attackers] of afterMap) {
    if (!attackers.has(movedTo)) continue;
    const beforeAttackers = beforeMap.get(square);
    // A slider that moves closer on the same line is not a new threat.
    if (!beforeAttackers?.has(movedFrom)) return true;
  }
  return false;
}

function hasDiscoveredAttack(beforeMap: Map<string, Set<string>>, afterMap: Map<string, Set<string>>, movedTo: Square): boolean {
  for (const [square, attackers] of afterMap) {
    const beforeAttackers = beforeMap.get(square);
    for (const attacker of attackers) {
      if (attacker === movedTo) continue;
      if (!beforeAttackers?.has(attacker)) return true;
    }
  }
  return false;
}

function newPinOrSkewer(
  before: { pins: Set<string>; skewers: Set<string> },
  after: { pins: Set<string>; skewers: Set<string> },
  kind: 'pins' | 'skewers',
): boolean {
  for (const key of after[kind]) if (!before[kind].has(key)) return true;
  return false;
}

interface BestMoveTactics {
  san: string;
  motifs: string[];
  captureGain: number;
  tactical: boolean;
}

/** Inspect the engine's best move for direct tactical motifs. */
function inspectMove(fenBefore: string, uci: string, mover: Color): BestMoveTactics | null {
  let chess: Chess;
  try {
    chess = new Chess(fenBefore);
  } catch {
    return null;
  }
  const beforeMap = valuableAttackMap(chess, mover);
  const beforePins = pinSkewers(chess, mover);
  let move: Move;
  try {
    move = chess.move(uciToMove(uci));
  } catch {
    return null;
  }
  const afterMap = valuableAttackMap(chess, mover);
  const afterPins = pinSkewers(chess, mover);
  const movedValue = PIECE_VALUES[(move.promotion ?? move.piece) as PieceSymbol];
  const motifs: string[] = [];
  if (hasFork(afterMap, chess, move.to as Square, movedValue)) motifs.push('fork');
  if (newPinOrSkewer(beforePins, afterPins, 'pins')) motifs.push('pin');
  if (newPinOrSkewer(beforePins, afterPins, 'skewers')) motifs.push('skewer');
  if (hasDiscoveredAttack(beforeMap, afterMap, move.to as Square)) motifs.push('discovered-attack');
  const afterFen = chess.fen();
  const mate = chess.isCheckmate();
  const canBeCaptured = !mate && chess.attackers(move.to as Square, otherColor(mover)).length > 0;
  const gainOnMove = canBeCaptured ? seeGain(afterFen, move.to as Square) : 0;
  if (!mate && gainOnMove >= 1.5) motifs.push('sacrifice');
  if (mate) motifs.push('checkmate');
  const captureGain = move.captured
    ? PIECE_VALUES[move.captured] +
      (move.promotion ? PIECE_VALUES[move.promotion] - 1 : 0) -
      Math.max(0, gainOnMove)
    : 0;
  return { san: move.san, motifs, captureGain, tactical: motifs.length > 0 || captureGain >= 2 };
}

/** A knight forks two or more valuable targets; the king counts as a target, pawns do not. */
function knightFork(chessAfter: Chess, knightColor: Color, knightSquare: Square): boolean {
  let targets = 0;
  let total = 0;
  for (const row of chessAfter.board()) {
    for (const sq of row) {
      if (!sq || sq.color === knightColor || sq.type === 'p') continue;
      if (!chessAfter.attackers(sq.square, knightColor).includes(knightSquare)) continue;
      targets++;
      total += PIECE_VALUES[sq.type];
    }
  }
  return targets >= 2 && total >= PIECE_VALUES.n;
}

interface PhaseAccumulator {
  phase: GamePhase;
  games: Set<string>;
  allPlayerMoves: number;
  moves: number;
  accuracySum: number;
  accuracyCount: number;
  cplSum: number;
  inaccuracies: number;
  mistakes: number;
  blunders: number;
  forcingMoves: number;
  checks: number;
  captures: number;
  threats: number;
  levelForcingMoves: number;
  tradeMoves: number;
  calculatedMoves: number;
  prematureMoves: number;
  forcingAccuracySum: number;
  forcingAccuracyCount: number;
  forcingCplSum: number;
  prematureCplSum: number;
  motifs: Map<string, { count: number; sound: number }>;
  opportunities: number;
  converted: number;
  missed: number;
  opportunityAccuracySum: number;
  opportunityAccuracyCount: number;
  missedWithClock: number;
  missedLowTime: number;
  depth: Record<'2' | '3' | '4+', { sequences: number; sound: number }>;
  sequenceAccuracySum: number;
  sequenceAccuracyCount: number;
  calculatedExamples: PhaseEvidence[];
  prematureExamples: PhaseEvidence[];
  mistakeExamples: PhaseEvidence[];
  bestExamples: PhaseEvidence[];
  missedExamples: PhaseEvidence[];
  convertedExamples: PhaseEvidence[];
  blindSpots: Map<string, { count: number; examples: PhaseEvidence[] }>;
  gameOutcomes: { result: GameResult; moves: number; forcing: number }[];
}

function emptyAccumulator(phase: GamePhase): PhaseAccumulator {
  return {
    phase,
    games: new Set(),
    allPlayerMoves: 0,
    moves: 0,
    accuracySum: 0,
    accuracyCount: 0,
    cplSum: 0,
    inaccuracies: 0,
    mistakes: 0,
    blunders: 0,
    forcingMoves: 0,
    checks: 0,
    captures: 0,
    threats: 0,
    levelForcingMoves: 0,
    tradeMoves: 0,
    calculatedMoves: 0,
    prematureMoves: 0,
    forcingAccuracySum: 0,
    forcingAccuracyCount: 0,
    forcingCplSum: 0,
    prematureCplSum: 0,
    motifs: new Map(MOTIF_DEFS.map((m) => [m.key, { count: 0, sound: 0 }])),
    opportunities: 0,
    converted: 0,
    missed: 0,
    opportunityAccuracySum: 0,
    opportunityAccuracyCount: 0,
    missedWithClock: 0,
    missedLowTime: 0,
    depth: {
      '2': { sequences: 0, sound: 0 },
      '3': { sequences: 0, sound: 0 },
      '4+': { sequences: 0, sound: 0 },
    },
    sequenceAccuracySum: 0,
    sequenceAccuracyCount: 0,
    calculatedExamples: [],
    prematureExamples: [],
    mistakeExamples: [],
    bestExamples: [],
    missedExamples: [],
    convertedExamples: [],
    blindSpots: new Map(),
    gameOutcomes: [],
  };
}

function addBlindSpot(acc: PhaseAccumulator, key: string, evidence: PhaseEvidence): void {
  const entry = acc.blindSpots.get(key) ?? { count: 0, examples: [] };
  entry.count++;
  if (entry.examples.length < 2) entry.examples.push(evidence);
  acc.blindSpots.set(key, entry);
}

function makeEvidence(
  game: StoredGame,
  ply0: number,
  san: string,
  a: MoveAssessment | undefined,
  note: string,
  moverView = true,
): PhaseEvidence {
  // Evaluations are stored from the mover's view; negate them for opponent moves.
  const sign = moverView ? 1 : -1;
  return {
    gameRecordId: game.recordId,
    opponent: game.opponent || 'Unknown opponent',
    date: game.date,
    color: game.playerColor,
    opening: game.opening || 'Unclassified opening',
    result: game.result,
    ply: ply0 + 1,
    moveLabel: labelForPly(ply0, san),
    san,
    evalBefore: a ? sign * a.evalBefore : 0,
    evalAfter: a ? sign * a.evalAfter : 0,
    cpl: a?.cpl ?? 0,
    note,
  };
}

interface TurnRecord {
  phase: GamePhase;
  forcing: boolean;
  cpl: number | null;
  accuracy: number | null;
}

/**
 * Build the detailed phase report: opening, middlegame and endgame strengths,
 * weaknesses, aggression, tactical play and calculation depth. Only graded
 * moves enter motifs, tactical chances and depth. Replayed moves from all
 * games still feed forcing shares and results.
 */
export function* buildPhaseReportSteps(
  games: StoredGame[],
): Generator<{ progress: number; stage: string }, PhaseReport, void> {
  const accs: Record<GamePhase, PhaseAccumulator> = {
    opening: emptyAccumulator('opening'),
    middlegame: emptyAccumulator('middlegame'),
    endgame: emptyAccumulator('endgame'),
  };
  const familyStats = new Map<string, { family: string; color: Color; games: number; wins: number; draws: number; losses: number; example: PhaseEvidence | null }>();
  let analyzedGames = 0;
  let unanalyzedGames = 0;
  let analyzedMovesTotal = 0;

  for (let gameIndex = 0; gameIndex < games.length; gameIndex++) {
    const game = games[gameIndex];
    const player = game.playerColor;
    const opponent = otherColor(player);
    const family = openingFamily(game.opening || 'Unclassified');
    const familyKey = `${player}|${family}`;
    if (!familyStats.has(familyKey)) {
      familyStats.set(familyKey, { family, color: player, games: 0, wins: 0, draws: 0, losses: 0, example: null });
    }
    const fs = familyStats.get(familyKey)!;
    fs.games++;
    if (game.result === 'win') fs.wins++;
    else if (game.result === 'draw') fs.draws++;
    else fs.losses++;

    const analysis = game.analysis;
    const playerAssessments = analysis?.assessments[player] ?? [];
    const hasAnalysis = !!analysis && playerAssessments.length > 0;
    if (hasAnalysis) analyzedGames++;
    else unanalyzedGames++;

    const assessmentByPly = new Map<number, { a: MoveAssessment; mover: Color }>();
    if (analysis) {
      for (const color of ['w', 'b'] as const) {
        for (const a of analysis.assessments[color] ?? []) assessmentByPly.set(a.ply, { a, mover: color });
      }
    }

    let chess: Chess;
    try {
      chess = new Chess(game.startFen || undefined);
    } catch {
      yield { progress: Math.round(94 + ((gameIndex + 1) / Math.max(1, games.length)) * 5), stage: 'Building phase report' };
      continue;
    }

    const turns: TurnRecord[] = [];
    const phaseGameMoves: Record<GamePhase, { moves: number; forcing: number }> = {
      opening: { moves: 0, forcing: 0 },
      middlegame: { moves: 0, forcing: 0 },
      endgame: { moves: 0, forcing: 0 },
    };
    let lastBeforeFen = chess.fen();
    let lastPlayerTurn: { phase: GamePhase; ply0: number; assessment?: MoveAssessment } | null = null;

    for (let i = 0; i < game.moves.length; i++) {
      const beforeFen = chess.fen();
      lastBeforeFen = beforeFen;
      const mover = chess.turn() as Color;
      const isPlayer = mover === player;
      const phase = phaseForPly(beforeFen, i);
      const acc = accs[phase];

      // Board features that must be measured before the move.
      let beforeMap: Map<string, Set<string>> | null = null;
      let beforePins: { pins: Set<string>; skewers: Set<string> } | null = null;
      let pinsAgainstPlayer: Set<string> | null = null;
      if (isPlayer) {
        beforeMap = valuableAttackMap(chess, player);
        beforePins = pinSkewers(chess, player);
        pinsAgainstPlayer = pinSkewers(chess, opponent).pins;
      }

      let move: Move;
      try {
        move = chess.move(game.moves[i]);
      } catch {
        break;
      }
      const afterFen = chess.fen();
      const gameAssessment = assessmentByPly.get(i);
      const assessment = gameAssessment?.a;

      if (isPlayer) {
        acc.games.add(game.recordId);
        acc.allPlayerMoves++;
        phaseGameMoves[phase].moves++;
        if (assessment) {
          acc.moves++;
          analyzedMovesTotal++;
          acc.accuracySum += recklessAccuracy(assessment.evalBefore, assessment.evalAfter, assessment.cls === 'best');
          acc.accuracyCount++;
          acc.cplSum += assessment.cpl;
          if (assessment.cls === 'inaccuracy') acc.inaccuracies++;
          else if (assessment.cls === 'mistake') acc.mistakes++;
          else if (assessment.cls === 'blunder') acc.blunders++;
          if (assessment.cpl <= 20) {
            addExample(
              acc.bestExamples,
              makeEvidence(game, i, move.san, assessment, `Engine grade: ${GRADE_LABEL[assessment.cls]}, lost ${formatPawns(assessment.cpl)} pawns.`),
              byCplAsc,
            );
          }
          if (phase === 'opening' && assessment.cpl <= 50) {
            const familyRow = familyStats.get(familyKey)!;
            if (!familyRow.example || assessment.cpl < familyRow.example.cpl) {
              familyRow.example = makeEvidence(
                game,
                i,
                move.san,
                assessment,
                `Lowest-loss opening move in this game: engine grade ${GRADE_LABEL[assessment.cls]}, lost ${formatPawns(assessment.cpl)} pawns.`,
              );
            }
          }
          if (assessment.cpl > 50) {
            addExample(
              acc.mistakeExamples,
              makeEvidence(
                game,
                i,
                move.san,
                assessment,
                `${GRADE_LABEL[assessment.cls]}: evaluation moved from ${formatEval(assessment.evalBefore)} to ${formatEval(assessment.evalAfter)} for the player (${formatPawns(assessment.cpl)} pawns lost).`,
              ),
              byCplDesc,
            );
          }
        }

        const afterMap = valuableAttackMap(chess, player);
        const afterPins = pinSkewers(chess, player);
        const movedValue = PIECE_VALUES[(move.promotion ?? move.piece) as PieceSymbol];
        const isCheck = chess.isCheck();
        const isMate = chess.isCheckmate();
        const isCapture = !!move.captured;
        const threat = hasNewThreat(beforeMap!, afterMap, move.from as Square, move.to as Square);
        const trade = isCapture && chess.moves({ verbose: true }).some((m) => m.to === move.to && !!m.captured);
        const fork = hasFork(afterMap, chess, move.to as Square, movedValue);
        const pin = newPinOrSkewer(beforePins!, afterPins, 'pins');
        const skewer = newPinOrSkewer(beforePins!, afterPins, 'skewers');
        const discovered = hasDiscoveredAttack(beforeMap!, afterMap, move.to as Square);
        const canBeCaptured = !isMate && chess.attackers(move.to as Square, opponent).length > 0;
        const sacrifice = canBeCaptured && seeGain(afterFen, move.to as Square) >= 1.5;
        const forcing = isCheck || isCapture || threat;

        const motifKeys: string[] = [];
        if (fork) motifKeys.push('fork');
        if (pin) motifKeys.push('pin');
        if (skewer) motifKeys.push('skewer');
        if (discovered) motifKeys.push('discovered-attack');
        if (sacrifice) motifKeys.push('sacrifice');
        if (isMate) motifKeys.push('checkmate');
        if (assessment) {
          for (const key of motifKeys) {
            const entry = acc.motifs.get(key)!;
            entry.count++;
            if (assessment.cpl <= 50) entry.sound++;
          }
        }

        if (forcing) {
          acc.forcingMoves++;
          phaseGameMoves[phase].forcing++;
          if (isCheck) acc.checks++;
          if (isCapture) acc.captures++;
          if (threat) acc.threats++;
          if (assessment) {
            acc.forcingAccuracySum += recklessAccuracy(assessment.evalBefore, assessment.evalAfter, assessment.cls === 'best');
            acc.forcingAccuracyCount++;
            acc.forcingCplSum += assessment.cpl;
            if (assessment.evalBefore <= 50) {
              acc.levelForcingMoves++;
              if (assessment.cpl > 100) {
                acc.prematureMoves++;
                acc.prematureCplSum += assessment.cpl;
                addExample(
                  acc.prematureExamples,
                  makeEvidence(
                    game,
                    i,
                    move.san,
                    assessment,
                    `Premature forcing move: the player’s evaluation was ${formatEval(assessment.evalBefore)}, graded ${GRADE_LABEL[assessment.cls]}, lost ${formatPawns(assessment.cpl)} pawns.`,
                  ),
                  byCplDesc,
                );
              }
            }
            if (assessment.cpl <= 50) {
              acc.calculatedMoves++;
              addExample(
                acc.calculatedExamples,
                makeEvidence(
                  game,
                  i,
                  move.san,
                  assessment,
                  `Sound forcing move: within 0.50 pawns of the engine best, evaluation ${formatEval(assessment.evalAfter)}.`,
                ),
                byCplAsc,
              );
            }
          }
        }
        if (trade) acc.tradeMoves++;

        if (assessment && assessment.evalBefore >= 9000 && assessment.evalAfter < 9000) {
          addBlindSpot(
            acc,
            'missed-mate',
            makeEvidence(
              game,
              i,
              move.san,
              assessment,
              'A forced mate was available. This move let the mate escape.',
            ),
          );
        }
        if (assessment && assessment.cpl > 100 && pinsAgainstPlayer && pinsAgainstPlayer.size > 0) {
          addBlindSpot(
            acc,
            'pinned-piece',
            makeEvidence(
              game,
              i,
              move.san,
              assessment,
              `Played while a piece was pinned; graded ${GRADE_LABEL[assessment.cls]} for ${formatPawns(assessment.cpl)} pawns lost.`,
            ),
          );
        }

        // Engine tactical opportunity: the best move is a direct tactical blow.
        if (hasAnalysis && assessment && analysis) {
          const bestUci = analysis.bestMoves[i] ?? '';
          if (bestUci) {
            const best = inspectMove(beforeFen, bestUci, player);
            if (best?.tactical) {
              acc.opportunities++;
              acc.opportunityAccuracySum += recklessAccuracy(assessment.evalBefore, assessment.evalAfter, assessment.cls === 'best');
              acc.opportunityAccuracyCount++;
              const actualUci = `${move.from}${move.to}${move.promotion ?? ''}`;
              const topUci = analysis.topMoves?.[i] ?? [];
              const actualTactical = motifKeys.length > 0;
              const converted =
                actualUci === bestUci ||
                (topUci.includes(actualUci) && assessment.cpl <= 50) ||
                (actualTactical && assessment.cpl <= 50);
              if (converted) {
                acc.converted++;
                addExample(
                  acc.convertedExamples,
                  makeEvidence(
                    game,
                    i,
                    move.san,
                    assessment,
                    `Converted a tactical chance. Engine best ${best.san}; played ${move.san}, lost ${formatPawns(assessment.cpl)} pawns.`,
                  ),
                  byCplAsc,
                );
              } else {
                acc.missed++;
                const motifs = best.motifs.length ? best.motifs.map((key) => MOTIF_DEFS.find((m) => m.key === key)?.label ?? key).join(', ') : 'winning capture';
                addExample(
                  acc.missedExamples,
                  makeEvidence(
                    game,
                    i,
                    move.san,
                    assessment,
                    `Engine best ${best.san} (${motifs}) was a tactical chance. Played ${move.san}, graded ${GRADE_LABEL[assessment.cls]}, lost ${formatPawns(assessment.cpl)} pawns.`,
                  ),
                  byCplDesc,
                );
                const remaining = game.clocks?.[i];
                const initial = game.initialClock;
                if (remaining !== null && remaining !== undefined && initial && initial > 0) {
                  acc.missedWithClock++;
                  if (remaining < 0.2 * initial) acc.missedLowTime++;
                }
              }
            }
          }
        }

        turns.push({
          phase,
          forcing,
          cpl: assessment ? assessment.cpl : null,
          accuracy: assessment ? recklessAccuracy(assessment.evalBefore, assessment.evalAfter, assessment.cls === 'best') : null,
        });
        lastPlayerTurn = { phase, ply0: i, assessment };
      } else {
        const allowedBy = lastPlayerTurn && lastPlayerTurn.ply0 === i - 1 ? lastPlayerTurn : null;
        const allowedByMistake = allowedBy?.assessment && allowedBy.assessment.cpl > 100 ? allowedBy : null;
        // Opponent knight fork that the player's previous move allowed.
        if (allowedByMistake?.assessment && move.piece === 'n' && knightFork(chess, opponent, move.to as Square)) {
          addBlindSpot(
            accs[allowedByMistake.phase],
            'knight-fork',
            makeEvidence(
              game,
              allowedByMistake.ply0,
              allowedByMistake.assessment.san,
              allowedByMistake.assessment,
              `Allowed a knight fork: ${GRADE_LABEL[allowedByMistake.assessment.cls]}, lost ${formatPawns(allowedByMistake.assessment.cpl)} pawns.`,
            ),
          );
        }
        // Opponent wins material right after a player mistake or blunder.
        if (move.captured && allowedByMistake?.assessment) {
          const canRecapture = chess.attackers(move.to as Square, player).length > 0;
          const gain =
            PIECE_VALUES[move.captured] +
            (move.promotion ? PIECE_VALUES[move.promotion] - 1 : 0) -
            (canRecapture ? Math.max(0, seeGain(afterFen, move.to as Square)) : 0);
          if (gain >= 2) {
            addBlindSpot(
              accs[allowedByMistake.phase],
              'hanging-piece',
              makeEvidence(
                game,
                allowedByMistake.ply0,
                allowedByMistake.assessment.san,
                allowedByMistake.assessment,
                `Opponent won ${PIECE_NAMES[move.captured].toLowerCase()} on ${move.to} for a net gain of ${formatPawns(gain * 100)} pawns after this move.`,
              ),
            );
          }
        }
      }
    }

    // Back-rank checkmate losses.
    const lastMove = chess.history({ verbose: true }).at(-1);
    if (lastMove && lastMove.color === opponent && lastMove.san.endsWith('#') && (lastMove.piece === 'r' || lastMove.piece === 'q')) {
      const playerKing = chess.findPiece({ type: 'k', color: player })[0];
      const homeRank = player === 'w' ? '1' : '8';
      if (playerKing && playerKing[1] === homeRank) {
        const lastPly = game.moves.length - 1;
        const lastPhase = phaseForPly(lastBeforeFen, lastPly);
        const a = assessmentByPly.get(lastPly)?.a;
        addBlindSpot(
          accs[lastPhase],
          'back-rank',
          makeEvidence(game, lastPly, lastMove.san, a, 'Back-rank checkmate. The player’s king stayed on its home rank.', false),
        );
      }
    }

    // Forcing sequences and their soundness.
    let run: TurnRecord[] = [];
    const flushRun = () => {
      // Only fully analyzed runs enter the depth table; unanalyzed games have no engine soundness.
      if (run.length >= 2 && run.every((t) => t.cpl !== null)) {
        const key: '2' | '3' | '4+' = run.length === 2 ? '2' : run.length === 3 ? '3' : '4+';
        const firstPhase = run[0].phase;
        accs[firstPhase].depth[key].sequences++;
        if (run.every((t) => (t.cpl as number) <= 50)) accs[firstPhase].depth[key].sound++;
        for (const turn of run) {
          if (turn.cpl !== null && turn.accuracy !== null) {
            accs[turn.phase].sequenceAccuracySum += turn.accuracy;
            accs[turn.phase].sequenceAccuracyCount++;
          }
        }
      }
      run = [];
    };
    for (const turn of turns) {
      if (turn.forcing) run.push(turn);
      else flushRun();
    }
    flushRun();

    for (const phase of GAME_PHASES) {
      if (phaseGameMoves[phase].moves > 0) {
        accs[phase].gameOutcomes.push({
          result: game.result,
          moves: phaseGameMoves[phase].moves,
          forcing: phaseGameMoves[phase].forcing,
        });
      }
    }
    yield { progress: Math.round(94 + ((gameIndex + 1) / Math.max(1, games.length)) * 5), stage: 'Building phase report' };
  }

  const phases: PhaseStats[] = GAME_PHASES.map((phase) => {
    const acc = accs[phase];
    const accuracy = acc.accuracyCount > 0 ? acc.accuracySum / acc.accuracyCount : null;
    const acpl = acc.moves > 0 ? acc.cplSum / acc.moves : null;
    const estElo = acpl !== null ? acplToElo(acpl) : null;

    const forcingPct = pct(acc.forcingMoves, acc.allPlayerMoves);
    const analyzedPart = acc.moves;
    const levelForcingPct = pct(acc.levelForcingMoves, analyzedPart);
    const tradePct = pct(acc.tradeMoves, acc.allPlayerMoves);
    const tendency: PhaseAggression['tendency'] =
      forcingPct === null
        ? 'No data'
        : forcingPct >= 35
          ? 'Sharp'
          : tradePct !== null && tradePct >= 15
            ? 'Simplifies'
            : 'Balanced';

    const withMoves = acc.gameOutcomes.filter((g) => g.moves >= 1);
    const forcingShare = (g: { moves: number; forcing: number }) => (g.forcing / g.moves) * 100;
    const meanShare = (items: typeof withMoves) => average(items.map(forcingShare));
    const sharp = withMoves.filter((g) => g.moves >= 3 && forcingShare(g) >= 25);
    const quiet = withMoves.filter((g) => g.moves >= 3 && forcingShare(g) < 25);
    const scorePctOf = (items: typeof withMoves) =>
      items.length > 0 ? (items.reduce((sum, g) => sum + scoreOf(g.result), 0) / items.length) * 100 : null;

    const sortExamples = (items: PhaseEvidence[], compare: (a: PhaseEvidence, b: PhaseEvidence) => number) =>
      [...items].sort(compare).slice(0, 3);

    const aggression: PhaseAggression = {
      playerMoves: acc.allPlayerMoves,
      analyzedMoves: acc.moves,
      forcingMoves: acc.forcingMoves,
      forcingPct,
      checks: acc.checks,
      captures: acc.captures,
      threats: acc.threats,
      levelForcingMoves: acc.levelForcingMoves,
      levelForcingPct,
      tradeMoves: acc.tradeMoves,
      tradePct,
      tendency,
      calculatedMoves: acc.calculatedMoves,
      prematureMoves: acc.prematureMoves,
      forcingAccuracy: acc.forcingAccuracyCount > 0 ? acc.forcingAccuracySum / acc.forcingAccuracyCount : null,
      forcingAvgCpl: acc.forcingAccuracyCount > 0 ? acc.forcingCplSum / acc.forcingAccuracyCount : null,
      prematureAvgCpl: acc.prematureMoves > 0 ? acc.prematureCplSum / acc.prematureMoves : null,
      winForcingPct: meanShare(withMoves.filter((g) => g.result === 'win')),
      drawForcingPct: meanShare(withMoves.filter((g) => g.result === 'draw')),
      lossForcingPct: meanShare(withMoves.filter((g) => g.result === 'loss')),
      sharpGames: sharp.length,
      sharpScorePct: scorePctOf(sharp),
      quietGames: quiet.length,
      quietScorePct: scorePctOf(quiet),
      calculatedExamples: sortExamples(acc.calculatedExamples, byCplAsc),
      prematureExamples: sortExamples(acc.prematureExamples, byCplDesc),
    };

    const motifs: PhaseMotif[] = MOTIF_DEFS.map((def) => {
      const entry = acc.motifs.get(def.key) ?? { count: 0, sound: 0 };
      return {
        key: def.key,
        label: def.label,
        count: entry.count,
        sound: entry.sound,
        soundPct: pct(entry.sound, entry.count),
      };
    });
    const blindSpots: PhaseBlindSpot[] = [...acc.blindSpots.entries()]
      .map(([key, value]) => ({
        key,
        label: BLIND_SPOT_DEFS[key]?.label ?? key,
        count: value.count,
        detail: BLIND_SPOT_DEFS[key]?.detail ?? '',
        examples: value.examples,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    const depth: PhaseDepth[] = (['2', '3', '4+'] as const).map((key) => {
      const entry = acc.depth[key];
      return {
        key,
        label: key === '4+' ? '4 or more moves' : `${key} moves`,
        sequences: entry.sequences,
        sound: entry.sound,
        successPct: pct(entry.sound, entry.sequences),
      };
    });

    const tactics: PhaseTactics = {
      analyzedMoves: acc.moves,
      forcingAccuracy: acc.sequenceAccuracyCount > 0 ? acc.sequenceAccuracySum / acc.sequenceAccuracyCount : null,
      opportunities: acc.opportunities,
      converted: acc.converted,
      missed: acc.missed,
      conversionPct: pct(acc.converted, acc.opportunities),
      opportunityAccuracy: acc.opportunityAccuracyCount > 0 ? acc.opportunityAccuracySum / acc.opportunityAccuracyCount : null,
      missedWithClock: acc.missedWithClock,
      missedLowTime: acc.missedLowTime,
      motifs,
      blindSpots,
      depth,
      missedExamples: sortExamples(acc.missedExamples, byCplDesc),
      convertedExamples: sortExamples(acc.convertedExamples, byCplAsc),
    };

    const mistakes = sortExamples(acc.mistakeExamples, byCplDesc);
    const bestMoves = sortExamples(acc.bestExamples, byCplAsc);
    const label = PHASE_LABEL[phase];
    const lowerLabel = label.toLowerCase();
    const errors = { inaccuracies: acc.inaccuracies, mistakes: acc.mistakes, blunders: acc.blunders };
    const pctText = (value: number | null) => (value === null ? '—' : `${value.toFixed(1)}%`);

    const strengths: PhaseFinding[] = [];
    if (acc.moves >= 5 && accuracy !== null && accuracy >= 80) {
      strengths.push({
        title: `Accurate ${lowerLabel} play`,
        detail: `${accuracy.toFixed(1)}% move accuracy over ${acc.moves} analyzed moves from ${acc.games.size} games (average loss ${(acpl! / 100).toFixed(2)} pawns per move; estimated ${Math.round(estElo!)} Elo).`,
        examples: bestMoves.slice(0, 2),
      });
    }
    if (acc.moves >= 5 && errors.mistakes + errors.blunders === 0) {
      strengths.push({
        title: `No mistakes or blunders in the ${lowerLabel}`,
        detail: `0 mistakes and 0 blunders across ${acc.moves} analyzed moves; ${errors.inaccuracies} inaccuracies.`,
        examples: bestMoves.slice(0, 2),
      });
    }
    if (acc.calculatedMoves >= 2 && acc.prematureMoves === 0) {
      strengths.push({
        title: 'Forcing moves are sound',
        detail: `${acc.calculatedMoves} forcing moves stayed within 0.50 pawns of the engine best, and 0 were premature (a mistake or blunder in a level or worse position) from ${acc.moves} analyzed moves.`,
        examples: aggression.calculatedExamples.slice(0, 2),
      });
    }
    if (tactics.opportunities >= 2 && (tactics.conversionPct ?? 0) >= 50) {
      strengths.push({
        title: 'Converts tactical chances',
        detail: `Converted ${tactics.converted} of ${tactics.opportunities} engine tactical opportunities (${pctText(tactics.conversionPct)}); missed ${tactics.missed}.`,
        examples: tactics.convertedExamples.slice(0, 2),
      });
    }
    if (phase === 'opening') {
      const familyRows = [...familyStats.values()].filter((f) => f.games >= 2);
      const bestFamily = [...familyRows].sort((a, b) => {
        const score = (x: typeof a) => ((x.wins + 0.5 * x.draws) / x.games) * 100;
        return score(b) - score(a) || b.games - a.games;
      })[0];
      if (bestFamily) {
        const score = ((bestFamily.wins + 0.5 * bestFamily.draws) / bestFamily.games) * 100;
        if (score >= 60) {
          strengths.push({
            title: `Scores well in ${bestFamily.family}`,
            detail: `${score.toFixed(0)}% score as ${bestFamily.color === 'w' ? 'White' : 'Black'} in ${bestFamily.games} games (${bestFamily.wins}W ${bestFamily.draws}D ${bestFamily.losses}L). This shows results, not proof that the opening caused them.`,
            examples: bestFamily.example ? [bestFamily.example] : [],
          });
        }
      }
    }
    if (strengths.length === 0) {
      strengths.push(
        acc.allPlayerMoves === 0
          ? {
              title: `No ${lowerLabel} moves in this sample`,
              detail: `The current sample has 0 player moves in this phase. Nothing can be measured for the ${lowerLabel} yet.`,
              examples: [],
            }
          : {
              title: `No ${lowerLabel} strength passed the threshold`,
              detail: `${acc.moves} analyzed moves across ${acc.games.size} games: ${errors.inaccuracies} inaccuracies, ${errors.mistakes} mistakes, ${errors.blunders} blunders; ${tactics.converted} of ${tactics.opportunities} tactical chances converted. This is a sample result, not a negative grade.`,
              examples: bestMoves.slice(0, 1),
            },
      );
    }

    const weaknesses: PhaseFinding[] = [];
    if (errors.mistakes + errors.blunders > 0) {
      const costliest = mistakes[0];
      weaknesses.push({
        title: `Costly ${lowerLabel} errors`,
        detail: `${errors.blunders} blunder${errors.blunders === 1 ? '' : 's'} and ${errors.mistakes} mistake${errors.mistakes === 1 ? '' : 's'} across ${acc.moves} analyzed moves (${errors.inaccuracies} inaccuracies).${costliest ? ` Costliest: ${costliest.moveLabel} vs ${costliest.opponent}, ${formatPawns(costliest.cpl)} pawns lost (${formatEval(costliest.evalBefore)} to ${formatEval(costliest.evalAfter)}).` : ''}`,
        examples: mistakes.slice(0, 2),
      });
    }
    if (acc.prematureMoves > 0) {
      weaknesses.push({
        title: 'Premature aggression',
        detail: `${acc.prematureMoves} forcing move${acc.prematureMoves === 1 ? '' : 's'} in level or worse positions (evaluation at most +0.50) lost more than 1.00 pawn each. That is ${pctText(pct(acc.prematureMoves, acc.moves))} of this phase’s analyzed moves.`,
        examples: aggression.prematureExamples.slice(0, 2),
      });
    }
    if (tactics.missed > 0 && (tactics.missed >= 2 || tactics.missed >= tactics.converted)) {
      weaknesses.push({
        title: 'Tactical chances missed',
        detail: `Missed ${tactics.missed} of ${tactics.opportunities} engine tactical opportunities (${pctText(pct(tactics.missed, tactics.opportunities))}). ${tactics.missedWithClock > 0 ? `${tactics.missedLowTime} of ${tactics.missedWithClock} missed chances with clock data were played with under 20% of the starting clock left.` : 'No missed chance had clock data.'}`,
        examples: tactics.missedExamples.slice(0, 2),
      });
    }
    if (blindSpots.length > 0) {
      const top = blindSpots[0];
      weaknesses.push({
        title: `${top.label} blind spot`,
        detail: `${top.count} case${top.count === 1 ? '' : 's'} in this phase. ${top.detail}`,
        examples: top.examples.slice(0, 2),
      });
    }
    if (weaknesses.length === 0) {
      weaknesses.push(
        acc.allPlayerMoves === 0
          ? {
              title: `No ${lowerLabel} weakness can be measured`,
              detail: `The current sample has 0 player moves in this phase, so there is no ${lowerLabel} evidence to grade.`,
              examples: [],
            }
          : {
              title: `No ${lowerLabel} weakness passed the threshold`,
              detail: `${acc.moves} analyzed moves across ${acc.games.size} games had ${errors.mistakes + errors.blunders} mistakes or blunders; ${acc.prematureMoves} premature forcing moves and ${tactics.missed} missed tactical chances.`,
              examples: [],
            },
      );
    }

    const engineNote =
      acc.allPlayerMoves === 0
        ? 'No player moves in this phase in the current sample.'
        : acc.moves === 0
          ? `${acc.allPlayerMoves} replayed player moves in ${acc.games.size} game${acc.games.size === 1 ? '' : 's'}, none with engine grades. Accuracy, error counts and tactical chances cannot be measured yet.`
          : `In ${acc.games.size} game${acc.games.size === 1 ? '' : 's'} with moves: ${acc.moves} engine-graded player moves, ${accuracy!.toFixed(1)}% accuracy, ${(acpl! / 100).toFixed(2)} pawns lost per move, ${errors.inaccuracies} inaccuracies, ${errors.mistakes} mistakes, ${errors.blunders} blunders; ${tactics.converted} of ${tactics.opportunities} tactical chances converted.`;
    const practicalNote =
      acc.allPlayerMoves === 0
        ? 'No player moves in this phase in the current sample, so practical difficulty cannot be measured.'
        : acc.moves === 0
          ? 'No engine-graded moves in this phase, so practical difficulty and time trouble cannot be measured.'
          : tactics.missed === 0
            ? 'No tactical chance was missed in this phase. Engine grades measure move quality, not how easy a move is to find.'
            : tactics.missedWithClock > 0
              ? `${tactics.missedLowTime} of ${tactics.missedWithClock} missed tactical chances with clock data were played with under 20% of the starting clock left. Engine grades measure move quality, not how easy a move is to find.`
              : `None of the ${tactics.missed} missed tactical chances had clock data, so time trouble cannot be measured. Engine grades measure move quality, not how easy a move is to find.`;

    return {
      phase,
      label,
      games: acc.games.size,
      moves: acc.moves,
      allPlayerMoves: acc.allPlayerMoves,
      accuracy,
      acpl,
      estElo,
      errors,
      strengths,
      weaknesses,
      engineNote,
      practicalNote,
      aggression,
      tactics,
    };
  });

  return {
    phases,
    totalGames: games.length,
    analyzedGames,
    unanalyzedGames,
    analyzedMoves: analyzedMovesTotal,
  };
}

/** Build the full phase report in one synchronous call (used by tests and callers that do not stream progress). */
export function buildPhaseReport(games: StoredGame[]): PhaseReport {
  const steps = buildPhaseReportSteps(games);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
