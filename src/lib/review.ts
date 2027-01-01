import { Chess, type Move, type Square } from 'chess.js';
import type { Color, GameAnalysis, GamePhase, MoveAssessment } from '../types';
import type { BlendBook } from './blend';
import { GAME_PHASES, PHASE_LABEL, acplToElo, recklessAccuracy } from './analysis';
import { PIECE_VALUES, normalizeFenKey, phaseForPly, replayMoves, seeGain, uciToMove } from './chess';
import { moveLabel } from './explain';
import { isKnownOpeningPosition } from './openings';
import { buildThreatReport } from './threats';
import { MOVE_GRADE_THRESHOLDS } from './moveClassification';

export type ReviewClass =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'tricky'
  | 'excellent'
  | 'inaccuracy'
  | 'miss'
  | 'mistake'
  | 'blunder';

/** Priority order for the move review lists, from best category to worst. */
export const REVIEW_CLASS_ORDER: ReviewClass[] = [
  'book',
  'brilliant',
  'great',
  'best',
  'tricky',
  'excellent',
  'inaccuracy',
  'miss',
  'mistake',
  'blunder',
];

export const REVIEW_CLASS_INFO: Record<ReviewClass, { label: string; description: string }> = {
  book: { label: 'Book moves', description: 'Moves from the opening book.' },
  brilliant: {
    label: 'Brilliant Moves',
    description:
      'A sound sacrifice within 0.20 pawns of the best engine move that gives at least 1.50 pawns of material and still leaves the mover winning by at least +1.00. Rating changes the bar: a sacrifice that earns Brilliant for a lower-rated player can be only Best for a higher-rated player.',
  },
  great: {
    label: 'Great Moves',
    description: 'The only move that wins, keeps equality, or avoids loss. If several moves are equally good, it is Best, not Great.',
  },
  best: { label: 'Best Moves', description: 'The engine’s first choice for the position. Straightforward moves can be Best.' },
  tricky: { label: 'Tricky Moves', description: 'Sets a trap: a careless reply can lose material or allow a strong attack.' },
  excellent: {
    label: 'Excellent Moves',
    description: 'A strong move close to the best move that is not the first choice: an engine top-five move or a move within 0.50 pawns of the best move.',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    description: 'Loses more than 0.50 and up to 1.00 pawns of evaluation. Example: a positional concession or a missed improvement.',
  },
  miss: { label: 'Miss', description: 'A free capture was available and was not played.' },
  mistake: {
    label: 'Mistakes',
    description: 'Loses more than 1.00 and up to 2.00 pawns of evaluation. Example: a tactical oversight or a serious strategic error.',
  },
  blunder: {
    label: 'Blunders',
    description: 'Loses more than 2.00 pawns of evaluation. Example: turning a win into a draw or loss, hanging a piece, or missing a mate threat.',
  },
};

export interface ReviewItem {
  /** 1-based ply number. */
  ply: number;
  moveLabel: string;
  san: string;
  cls: ReviewClass;
  cpl: number;
  side: 'player' | 'bot';
  note: string;
}

export interface ReviewGroup {
  cls: ReviewClass;
  label: string;
  description: string;
  items: ReviewItem[];
}

export interface GameReview {
  depth: number;
  playerColor: Color;
  opening: string | null;
  resultTitle: string;
  resultReason: string;
  overview: string;
  strengths: string[];
  weaknesses: string[];
  crucial: ReviewItem[];
  blunders: ReviewItem[];
  brilliancies: ReviewItem[];
  /** All game moves grouped by the priority order above. */
  groups: ReviewGroup[];
  accuracy: number;
  acpl: number;
  moves: number;
  bestMoves: number;
  botName: string;
  botAccuracy: number;
  botAcpl: number;
  counts: Record<ReviewClass, number>;
}

function pct(part: number, whole: number): string {
  if (!whole) return '0%';
  return `${Math.round((part / whole) * 100)}%`;
}

function bestSanFor(fenBefore: string, uci: string): string | null {
  if (!uci) return null;
  try {
    return new Chess(fenBefore).move(uciToMove(uci)).san;
  } catch {
    return null;
  }
}

function itemNote(a: MoveAssessment, cls: ReviewClass, bestSan: string | null, botName?: string): string {
  const pawns = (a.cpl / 100).toFixed(1);
  switch (cls) {
    case 'book':
      return 'A known opening move.';
    case 'brilliant':
      return 'A sound sacrifice that keeps a winning position.';
    case 'great':
      return 'The only move that wins, keeps equality, or avoids loss.';
    case 'best':
      return 'The engine’s first choice for the position.';
    case 'tricky':
      return 'Sets a trap: a careless reply loses material or allows a strong attack.';
    case 'excellent':
      return 'A strong move close to the best move.';
    case 'inaccuracy':
      return bestSan ? `A small slip. ${bestSan} was better, and this costs about ${pawns} pawns.` : `A small slip that costs about ${pawns} pawns.`;
    case 'miss':
      return bestSan ? `Missed a free capture. ${bestSan} wins material.` : 'Missed a free piece or pawn.';
    case 'mistake':
      return bestSan ? `A mistake. ${bestSan} was better, and this costs about ${pawns} pawns.` : `A mistake that costs about ${pawns} pawns.`;
    default:
      return `${botName ? `${botName} made a blunder` : 'A blunder'}. ${bestSan ? `${bestSan} was much better, and this` : 'This'} costs about ${pawns} pawns.`;
  }
}

function bookHasMove(book: BlendBook | undefined, fenBefore: string, uci: string): boolean {
  if (!book) return false;
  const entry = book.positions[normalizeFenKey(fenBefore)];
  return !!entry && (entry.moves[uci] ?? 0) > 0;
}

function bestCaptureGain(fen: string): number {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return 0;
  }
  let best = 0;
  for (const move of chess.moves({ verbose: true })) {
    if (!move.captured) continue;
    try {
      const next = new Chess(fen);
      const played = next.move({ from: move.from, to: move.to, promotion: move.promotion });
      const value = PIECE_VALUES[move.captured] + (move.promotion ? PIECE_VALUES[move.promotion] - 1 : 0);
      const gain = value - seeGain(next.fen(), played.to as Square);
      if (gain > best) best = gain;
    } catch {
      /* skip a move that cannot be replayed */
    }
  }
  return best;
}

function actualCaptureGain(fenBefore: string, move: Move | undefined): number {
  if (!move?.captured) return 0;
  try {
    const next = new Chess(fenBefore);
    const played = next.move({ from: move.from, to: move.to, promotion: move.promotion });
    const value = PIECE_VALUES[move.captured] + (move.promotion ? PIECE_VALUES[move.promotion] - 1 : 0);
    return value - seeGain(next.fen(), played.to as Square);
  } catch {
    return 0;
  }
}

export function classifyReviewMove(input: {
  a: MoveAssessment;
  move: Move | undefined;
  fenBefore: string;
  fenAfter: string;
  bestUci: string;
  topUci: string[];
  book?: BlendBook;
}): ReviewClass {
  const { a, move, fenBefore, fenAfter, bestUci, topUci, book } = input;

  // Follow the priority order: book, brilliant, great, best, tricky, excellent,
  // inaccuracy, miss, mistake, blunder.
  // A book move is opening theory that is still sound. A dubious theory move
  // with a large loss is graded on its merits instead.
  if (a.cpl <= 50 && (bookHasMove(book, fenBefore, a.uci) || isKnownOpeningPosition(fenAfter))) {
    return 'book';
  }
  if (a.cls === 'brilliant') return 'brilliant';

  const isTopEngine = a.cls === 'best' || (bestUci !== '' && bestUci === a.uci);
  if (isTopEngine) {
    const swing = a.evalAfter - a.evalBefore;
    const changesDynamic = swing >= 120 || (a.evalBefore <= 50 && a.evalAfter >= 150);
    return changesDynamic ? 'great' : 'best';
  }

  if (a.cpl <= 100) {
    const threat = buildThreatReport(fenBefore, a.uci);
    if (threat && threat.threats.length > 0) return 'tricky';
  }

  const hasTop5 = topUci.length >= 2;
  const isTop5 = hasTop5 ? topUci.includes(a.uci) : a.cls === 'excellent' || a.cpl <= 20;
  if (isTop5 || a.cpl <= 50) return 'excellent';

  const maxGain = bestCaptureGain(fenBefore);
  const gain = actualCaptureGain(fenBefore, move);
  if (maxGain >= 1 && gain < maxGain) return 'miss';

  // Same centipawn thresholds as the shared move classifier in analysis.ts.
  if (a.cpl <= MOVE_GRADE_THRESHOLDS.mistake) return 'inaccuracy';
  if (a.cpl <= MOVE_GRADE_THRESHOLDS.blunder) return 'mistake';
  return 'blunder';
}

/** Classify every move of a replay with the shared review rules, keyed by 1-based ply. */
export function reviewClassesForReplay(
  analysis: GameAnalysis,
  replay: { moves: Move[]; positions: string[] },
  book?: BlendBook,
): Record<number, ReviewClass> {
  const out: Record<number, ReviewClass> = {};
  for (const color of ['w', 'b'] as const) {
    for (const a of analysis.assessments[color] ?? []) {
      const fenBefore = replay.positions[a.ply] ?? replay.positions[0] ?? '';
      const fenAfter = replay.positions[a.ply + 1] ?? fenBefore;
      out[a.ply + 1] = classifyReviewMove({
        a,
        move: replay.moves[a.ply],
        fenBefore,
        fenAfter,
        bestUci: analysis.bestMoves[a.ply] ?? '',
        topUci: analysis.topMoves?.[a.ply] ?? [],
        book,
      });
    }
  }
  return out;
}

/** Classify every move of both sides with the shared review rules. */
function buildReviewItems(input: {
  analysis: GameAnalysis;
  movesSan: string[];
  playerColor: Color;
  botName: string;
  book?: BlendBook;
}): { playerItems: ReviewItem[]; botItems: ReviewItem[]; positions: string[] } {
  const { analysis, movesSan, playerColor, botName, book } = input;
  const botColor: Color = playerColor === 'w' ? 'b' : 'w';
  const player = analysis.assessments[playerColor];
  const bot = analysis.assessments[botColor];
  const replay = replayMoves(movesSan);
  const positions = replay.positions;

  const toItem = (a: MoveAssessment, side: 'player' | 'bot'): ReviewItem => {
    const fenBefore = positions[a.ply] ?? positions[0];
    const fenAfter = positions[a.ply + 1] ?? fenBefore;
    const bestUci = analysis.bestMoves[a.ply] ?? '';
    const topUci = analysis.topMoves?.[a.ply] ?? [];
    const bestSan = bestSanFor(fenBefore, bestUci);
    const cls = classifyReviewMove({
      a,
      move: replay.moves[a.ply],
      fenBefore,
      fenAfter,
      bestUci,
      topUci,
      book,
    });
    return {
      ply: a.ply + 1,
      moveLabel: moveLabel(a.ply + 1, a.san),
      san: a.san,
      cls,
      cpl: a.cpl,
      side,
      note: itemNote(a, cls, bestSan, side === 'bot' ? botName : undefined),
    };
  };

  return {
    playerItems: player.map((a) => toItem(a, 'player')),
    botItems: bot.map((a) => toItem(a, 'bot')),
    positions,
  };
}

/**
 * Build the bot's post-game review from a finished game analysis. Every line
 * comes from the engine assessments and the board; nothing is invented.
 */
export function buildGameReview(input: {
  analysis: GameAnalysis;
  movesSan: string[];
  playerColor: Color;
  botName: string;
  resultTitle: string;
  resultReason: string;
  openingName?: string | null;
  book?: BlendBook;
}): GameReview {
  const { analysis, movesSan, playerColor, botName, book } = input;
  const botColor: Color = playerColor === 'w' ? 'b' : 'w';
  const player = analysis.assessments[playerColor];
  const summary = analysis.summary[playerColor];
  const botSummary = analysis.summary[botColor];
  const { playerItems, botItems, positions } = buildReviewItems({ analysis, movesSan, playerColor, botName, book });
  const allItems = [...playerItems, ...botItems];

  const counts: Record<ReviewClass, number> = {
    book: 0,
    brilliant: 0,
    great: 0,
    best: 0,
    tricky: 0,
    excellent: 0,
    inaccuracy: 0,
    miss: 0,
    mistake: 0,
    blunder: 0,
  };
  for (const item of playerItems) counts[item.cls]++;

  const groups: ReviewGroup[] = REVIEW_CLASS_ORDER.map((cls) => ({
    cls,
    label: REVIEW_CLASS_INFO[cls].label,
    description: REVIEW_CLASS_INFO[cls].description,
    items: allItems.filter((item) => item.cls === cls).sort((a, b) => a.ply - b.ply),
  }));

  const n = player.length;
  const pawns = (v: number) => `${(v / 100).toFixed(1)}`;
  const accuracy = summary?.accuracy ?? 0;
  const acpl = summary?.acpl ?? 0;
  const botAccuracy = botSummary?.accuracy ?? 0;
  const botAcpl = botSummary?.acpl ?? 0;
  const blunderCount = counts.blunder;
  const mistakeCount = counts.mistake;
  const inaccuracyCount = counts.inaccuracy;
  const clean = counts.book + counts.brilliant + counts.great + counts.best + counts.tricky + counts.excellent;

  /* Overview */
  const totalMoves = Math.ceil(movesSan.length / 2);
  const lines: string[] = [];
  lines.push(
    `${input.resultTitle} after ${totalMoves} move${totalMoves === 1 ? '' : 's'}${input.openingName ? ` from the ${input.openingName}` : ''}.`,
  );
  if (n === 0) {
    lines.push('You did not get to make a move, so there is no move-by-move review for you.');
  } else {
    lines.push(
      `You made ${n} move${n === 1 ? '' : 's'} with ${accuracy.toFixed(0)}% accuracy. Your average loss was ${(acpl / 100).toFixed(2)} pawns per move (${acpl.toFixed(0)} centipawns). ${botName} finished with ${botAccuracy.toFixed(0)}% accuracy.`,
    );
    if (counts.brilliant > 0) lines.push(`You found ${counts.brilliant} brillianc${counts.brilliant === 1 ? 'y' : 'ies'}.`);
    if (blunderCount > 0) lines.push(`There ${blunderCount === 1 ? 'was' : 'were'} ${blunderCount} blunder${blunderCount === 1 ? '' : 's'} and ${mistakeCount} mistake${mistakeCount === 1 ? '' : 's'}.`);
    else if (mistakeCount > 0) lines.push(`There were no blunders, but ${mistakeCount} mistake${mistakeCount === 1 ? '' : 's'}.`);
    else lines.push('You did not blunder or make a clear mistake.');
  }

  /* Strengths */
  const strengths: string[] = [];
  if (n > 0) {
    if (clean > 0) strengths.push(`${clean} of your ${n} moves (${pct(clean, n)}) were in the top categories: book, brilliant, great, best, tricky or excellent.`);
    if (blunderCount === 0 && n >= 6) strengths.push('No blunders: you stayed in the game from start to finish.');
    const openingMoves = player.filter((a) => a.ply < 20);
    const openingErrors = openingMoves.filter((a) => a.cls === 'blunder' || a.cls === 'mistake').length;
    if (openingMoves.length >= 4 && openingErrors === 0) strengths.push(`Clean opening: no mistakes or blunders in your first ${openingMoves.length} moves.`);
    if (counts.best >= 3) strengths.push(`You matched Reckless first choice ${counts.best} time${counts.best === 1 ? '' : 's'}.`);
    if (counts.brilliant > 0) strengths.push(`Brilliancy: ${playerItems.find((i) => i.cls === 'brilliant')?.moveLabel} was a sound sacrifice.`);
    const lastMoves = player.slice(-Math.min(8, n));
    if (n >= 16 && lastMoves.length >= 4) {
      const lateErrors = lastMoves.filter((a) => a.cls === 'blunder' || a.cls === 'mistake').length;
      if (lateErrors === 0) strengths.push('Strong finish: no mistakes or blunders in your last moves.');
    }
    if (input.resultTitle.toLowerCase().includes('win')) strengths.push('You converted the game into a win.');
    if (strengths.length === 0) strengths.push('You kept playing and finished the game.');
  } else {
    strengths.push('No moves were played on your side.');
  }

  /* Weaknesses */
  const weaknesses: string[] = [];
  if (n > 0) {
    if (blunderCount > 0 || mistakeCount > 0) {
      weaknesses.push(`${blunderCount} blunder${blunderCount === 1 ? '' : 's'} and ${mistakeCount} mistake${mistakeCount === 1 ? '' : 's'} cost material or position.`);
    }
    if (inaccuracyCount > 0) weaknesses.push(`${inaccuracyCount} inaccurac${inaccuracyCount === 1 ? 'y' : 'ies'} (small slips that lose a little advantage).`);
    if (counts.miss > 0) weaknesses.push(`${counts.miss} missed free piece${counts.miss === 1 ? '' : 's'} or pawn${counts.miss === 1 ? '' : 's'}.`);
    const worst = [...player].sort((a, b) => b.cpl - a.cpl).find((a) => a.cls === 'blunder' || a.cls === 'mistake');
    if (worst) {
      const bestSan = bestSanFor(positions[worst.ply] ?? positions[0], analysis.bestMoves[worst.ply] ?? '');
      weaknesses.push(
        `Move ${moveLabel(worst.ply + 1, worst.san)} was the costliest: about ${pawns(worst.cpl)} pawns lost${bestSan ? `. ${bestSan} was better` : ''}.`,
      );
    }
    const midErrors = player.filter((a) => a.ply >= 20 && a.ply < movesSan.length - 14 && (a.cls === 'blunder' || a.cls === 'mistake')).length;
    if (midErrors >= 2) weaknesses.push(`${midErrors} of your serious errors came in the middlegame (moves 11 to ${Math.max(11, totalMoves - 7)}).`);
    if (weaknesses.length === 0) weaknesses.push('No clear weaknesses: almost every move stayed close to Reckless best.');
  }

  /* Crucial moments: biggest swings by either side */
  const crucial = allItems
    .filter((i) => i.cpl >= 50)
    .sort((a, b) => b.cpl - a.cpl)
    .slice(0, 4);

  const blunders = playerItems.filter((i) => i.cls === 'blunder');
  const brilliancies = playerItems.filter((i) => i.cls === 'brilliant');

  return {
    depth: analysis.depth,
    playerColor,
    opening: input.openingName ?? null,
    resultTitle: input.resultTitle,
    resultReason: input.resultReason,
    overview: lines.join(' '),
    strengths,
    weaknesses,
    crucial,
    blunders,
    brilliancies,
    groups,
    accuracy,
    acpl,
    moves: n,
    bestMoves: counts.best,
    botName,
    botAccuracy,
    botAcpl,
    counts,
  };
}

export type DeepReviewErrorClass = 'inaccuracy' | 'miss' | 'mistake' | 'blunder';

export interface DeepReviewMistake {
  /** 1-based ply number. */
  ply: number;
  moveLabel: string;
  san: string;
  cls: DeepReviewErrorClass;
  cpl: number;
  bestSan: string | null;
  note: string;
}

export interface DeepReviewPhase {
  phase: GamePhase;
  label: string;
  /** Number of the player's moves in this phase. */
  moves: number;
  /** Estimated Elo from the centipawn loss of the player's moves in this phase. */
  elo: number | null;
  accuracy: number | null;
  acpl: number | null;
  mistakes: DeepReviewMistake[];
  improvements: string[];
  strengths: string[];
}

export interface DeepReview {
  depth: number;
  playerColor: Color;
  botName: string;
  opening: string | null;
  moves: number;
  elo: number | null;
  accuracy: number | null;
  acpl: number | null;
  /** Always in GAME_PHASES order: opening, middlegame, endgame. */
  phases: DeepReviewPhase[];
}

const STRONG_CLASSES: ReviewClass[] = ['brilliant', 'great', 'best', 'excellent'];

/**
 * Grade one player move for the Deep Review from its engine centipawn loss.
 * The best move never counts as an error, even in lost or won positions where
 * mate scores can distort the centipawn loss.
 */
export function deepErrorClassFor(a: MoveAssessment, reviewCls: ReviewClass): DeepReviewErrorClass | null {
  if (a.cls === 'best' || a.cls === 'brilliant') return null;
  // Same centipawn thresholds as the shared review classifier.
  if (a.cpl > MOVE_GRADE_THRESHOLDS.blunder) return 'blunder';
  if (reviewCls === 'miss') return 'miss';
  if (a.cpl > MOVE_GRADE_THRESHOLDS.mistake) return 'mistake';
  if (a.cpl > MOVE_GRADE_THRESHOLDS.inaccuracy) return 'inaccuracy';
  return null;
}

function deepMistakeNote(cls: DeepReviewErrorClass, cpl: number, bestSan: string | null): string {
  const pawns = (cpl / 100).toFixed(1);
  if (cls === 'miss') {
    return `Missed a free capture${bestSan ? ` (${bestSan})` : ''}. It cost about ${pawns} pawns.`;
  }
  const label = cls === 'inaccuracy' ? 'A small slip' : cls === 'mistake' ? 'A mistake' : 'A blunder';
  const cost = `About ${pawns} pawns lost.`;
  return bestSan ? `${label}. ${bestSan} was better. ${cost}` : `${label}. ${cost}`;
}

function phaseImprovements(input: {
  phase: GamePhase;
  mistakes: DeepReviewMistake[];
  moves: number;
  opening: string | null;
}): string[] {
  const { phase, mistakes, moves, opening } = input;
  if (moves === 0) return ['No moves in this part. Play a longer game to get an Elo rating for it.'];
  const out: string[] = [];
  const worst = mistakes[0];
  const blunders = mistakes.filter((m) => m.cls === 'blunder').length;
  const misses = mistakes.filter((m) => m.cls === 'miss').length;
  if (worst) {
    out.push(
      `Study move ${worst.moveLabel}. Replay the position before it and compare your move with ${worst.bestSan ? worst.bestSan : 'the stronger move'}.`,
    );
  }
  if (blunders) {
    out.push('Before each move, check what your opponent threatens and which of your pieces are undefended.');
  }
  if (misses) {
    out.push(
      `${misses === 1 ? 'A free capture was missed' : `${misses} free captures were missed`}. On every move, check forcing moves first: checks, captures and threats.`,
    );
  }
  if (phase === 'opening') {
    if (mistakes.length) {
      out.push(`Review this opening line${opening ? ` (${opening})` : ''}. Learn the ideas, not only the moves. Replay the first position where you left Reckless’s top choice.`);
    } else {
      out.push('Keep this opening line in your repertoire: no mistakes in this part.');
    }
  } else if (phase === 'middlegame') {
    if (mistakes.length >= 2) out.push('Work on tactics every day. Solve puzzles from quiet positions too.');
    else if (mistakes.length === 1) out.push('When a position gets quiet, compare two candidate moves and check the opponent’s threats before you commit.');
    else out.push('Compare two candidate moves on every turn to keep finding strong moves.');
  } else if (phase === 'endgame') {
    if (mistakes.length) out.push('Practise basic endgames: basic mates, king and pawn, and rook endings. Bring your king into play and push passed pawns.');
    else out.push('Keep this endgame technique: no mistakes in the final part.');
  }
  if (!out.length) out.push('No clear errors in this part. Keep this level of play.');
  return out.slice(0, 4);
}

function phaseStrengths(input: {
  phase: GamePhase;
  items: ReviewItem[];
  mistakes: DeepReviewMistake[];
  moves: number;
  accuracy: number | null;
}): string[] {
  const { phase, items, mistakes, moves, accuracy } = input;
  if (moves === 0) return [];
  const out: string[] = [];
  // A move that lost ground never counts as a strong move, whatever its review label.
  const mistakePlies = new Set(mistakes.map((mistake) => mistake.ply));
  const goodItems = items.filter((item) => !mistakePlies.has(item.ply));
  const strong = goodItems.filter((item) => STRONG_CLASSES.includes(item.cls)).length;
  if (strong > 0) {
    out.push(`${strong} of your ${moves} move${moves === 1 ? '' : 's'} (${pct(strong, moves)}) were top engine moves.`);
  }
  const brilliant = goodItems.find((item) => item.cls === 'brilliant');
  if (brilliant) out.push(`Brilliancy: ${brilliant.moveLabel} was a sound sacrifice.`);
  const bestCount = goodItems.filter((item) => item.cls === 'best').length;
  if (bestCount >= 2) out.push(`Matched Reckless first choice ${bestCount} times.`);
  const bookCount = goodItems.filter((item) => item.cls === 'book').length;
  if (phase === 'opening' && bookCount >= 2) out.push(`${bookCount} moves followed known opening theory.`);
  if (mistakes.length === 0 && moves >= 2) out.push('No inaccuracies, mistakes or blunders in this part.');
  if (accuracy !== null && accuracy >= 85 && moves >= 3) out.push(`High accuracy: ${accuracy.toFixed(0)}%.`);
  if (!out.length) out.push('You stayed in the game through this part.');
  return out.slice(0, 4);
}

/**
 * Split a finished game into opening, middlegame and endgame. Each part gets an
 * estimated Elo from the player's centipawn loss in that part, plus its
 * mistakes, improvements and strong points. All lines come from the engine
 * assessments and the board.
 */
export function buildDeepReview(input: {
  analysis: GameAnalysis;
  movesSan: string[];
  playerColor: Color;
  botName: string;
  openingName?: string | null;
  book?: BlendBook;
}): DeepReview {
  const { analysis, movesSan, playerColor, botName, book } = input;
  const player = analysis.assessments[playerColor];
  const { playerItems, positions } = buildReviewItems({ analysis, movesSan, playerColor, botName, book });
  const assessmentByPly = new Map(player.map((a) => [a.ply, a]));
  const itemsByPhase: Record<GamePhase, ReviewItem[]> = { opening: [], middlegame: [], endgame: [] };
  for (const item of playerItems) {
    const a = assessmentByPly.get(item.ply - 1);
    if (!a) continue;
    itemsByPhase[phaseForPly(positions[a.ply] ?? positions[0], a.ply)].push(item);
  }

  const opening = input.openingName ?? null;
  const phases: DeepReviewPhase[] = GAME_PHASES.map((phase) => {
    const items = itemsByPhase[phase].sort((a, b) => a.ply - b.ply);
    const assessments = items
      .map((item) => assessmentByPly.get(item.ply - 1))
      .filter((a): a is MoveAssessment => !!a);
    const moves = assessments.length;
    const acpl = moves ? assessments.reduce((sum, a) => sum + a.cpl, 0) / moves : null;
    const accuracy = moves
      ? assessments.reduce((sum, a) => sum + recklessAccuracy(a.evalBefore, a.evalAfter, a.cls === 'best'), 0) / moves
      : null;
    const elo = acpl !== null ? acplToElo(acpl) : null;
    const mistakes: DeepReviewMistake[] = items
      .map((item) => {
        const a = assessmentByPly.get(item.ply - 1);
        if (!a) return null;
        const cls = deepErrorClassFor(a, item.cls);
        if (!cls) return null;
        const bestSan = bestSanFor(positions[a.ply] ?? positions[0], analysis.bestMoves[a.ply] ?? '');
        const mistake: DeepReviewMistake = {
          ply: item.ply,
          moveLabel: item.moveLabel,
          san: item.san,
          cls,
          cpl: a.cpl,
          bestSan,
          note: deepMistakeNote(cls, a.cpl, bestSan),
        };
        return mistake;
      })
      .filter((mistake): mistake is DeepReviewMistake => !!mistake)
      .sort((a, b) => b.cpl - a.cpl || a.ply - b.ply);
    return {
      phase,
      label: PHASE_LABEL[phase],
      moves,
      elo,
      accuracy,
      acpl,
      mistakes,
      improvements: phaseImprovements({ phase, mistakes, moves, opening }),
      strengths: phaseStrengths({ phase, items, mistakes, moves, accuracy }),
    };
  });

  const overall = analysis.summary[playerColor];
  const hasOverall = player.length > 0 && overall.moves > 0;
  return {
    depth: analysis.depth,
    playerColor,
    botName,
    opening,
    moves: player.length,
    elo: hasOverall ? overall.estElo : null,
    accuracy: hasOverall ? overall.accuracy : null,
    acpl: hasOverall ? overall.acpl : null,
    phases,
  };
}
