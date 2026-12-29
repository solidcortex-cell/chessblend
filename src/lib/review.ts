import { Chess, type Move, type Square } from 'chess.js';
import type { Color, GameAnalysis, MoveAssessment } from '../types';
import type { BlendBook } from './blend';
import { PIECE_VALUES, formatEval, normalizeFenKey, replayMoves, seeGain, uciToMove } from './chess';
import { moveLabel } from './explain';
import { isKnownOpeningPosition } from './openings';
import { buildThreatReport } from './threats';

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
  brilliant: { label: 'Brilliant Moves', description: 'Sound sacrifices that keep a winning position.' },
  great: { label: 'Great Moves', description: 'Moves that change the dynamic of the game.' },
  best: { label: 'Best Moves', description: 'Top engine moves.' },
  tricky: { label: 'Tricky Moves', description: 'Moves that come with traps if the opponent is not careful.' },
  excellent: { label: 'Excellent Moves', description: 'Top 5 best moves.' },
  inaccuracy: { label: 'Inaccuracy', description: 'The correct piece is moved, but not to the right square.' },
  miss: { label: 'Miss', description: 'A free piece or pawn is missed.' },
  mistake: { label: 'Mistakes', description: 'A positional mistake that worsens the position.' },
  blunder: { label: 'Blunders', description: 'A mistake that turns the advantage to your opponent.' },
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
      return `Opening book move${bestSan ? `; Stockfish also looks at ${bestSan}` : ''}.`;
    case 'brilliant':
      return `Sound sacrifice that keeps a winning position (${formatEval(a.evalAfter)}).`;
    case 'great':
      return `Great move: it changes the dynamic of the game in your favour${bestSan ? `; Stockfish top choice is ${bestSan}` : ''}.`;
    case 'best':
      return 'Stockfish top choice.';
    case 'tricky':
      return `Tricky move: it sets a trap if the opponent is not careful${bestSan ? `; Stockfish preferred ${bestSan}` : ''}.`;
    case 'excellent':
      return `Excellent: inside Stockfish's top 5 moves${bestSan ? ` (best: ${bestSan})` : ''}, so it loses almost nothing.`;
    case 'inaccuracy':
      return `Inaccuracy: the right piece moved, but not to the right square${bestSan ? ` (${bestSan} was better)` : ''}; about ${pawns} pawns lost.`;
    case 'miss':
      return `Miss: a free piece or pawn was available${bestSan ? ` (${bestSan})` : ''}.`;
    case 'mistake':
      return `Mistake: positional error that worsens the position${bestSan ? `; Stockfish preferred ${bestSan}` : ''} (about ${pawns} pawns).`;
    default:
      return `${botName ? `${botName} blundered` : 'Blunder'}: about ${pawns} pawns lost${bestSan ? `; Stockfish preferred ${bestSan}` : ''}.`;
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
      const gain = PIECE_VALUES[move.captured] - seeGain(next.fen(), played.to as Square);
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
    return PIECE_VALUES[move.captured] - seeGain(next.fen(), played.to as Square);
  } catch {
    return 0;
  }
}

function classifyReviewMove(input: {
  a: MoveAssessment;
  move: Move | undefined;
  fenBefore: string;
  fenAfter: string;
  bestUci: string;
  topUci: string[];
  book: BlendBook | undefined;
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
  if (isTop5) return 'excellent';

  if (a.cpl <= 100 && bestUci && bestUci !== a.uci && bestUci.slice(0, 2) === a.uci.slice(0, 2)) {
    return 'inaccuracy';
  }

  const maxGain = bestCaptureGain(fenBefore);
  const gain = actualCaptureGain(fenBefore, move);
  if (maxGain >= 1 && gain < maxGain) return 'miss';

  const lostAdvantage = a.evalBefore >= 0 && a.evalAfter < 0 && a.cpl >= 100;
  const isBlunder = lostAdvantage || a.cpl > 300;
  const isMistake = !isBlunder && (a.cpl > 20 || a.cls === 'good' || a.cls === 'mistake' || a.cls === 'inaccuracy');
  if (isMistake) return 'mistake';
  if (isBlunder) return 'blunder';
  return 'excellent';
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
  const bot = analysis.assessments[botColor];
  const summary = analysis.summary[playerColor];
  const botSummary = analysis.summary[botColor];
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

  const playerItems = player.map((a) => toItem(a, 'player'));
  const botItems = bot.map((a) => toItem(a, 'bot'));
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
      `You made ${n} move${n === 1 ? '' : 's'} with ${accuracy.toFixed(0)}% accuracy and lost ${acpl.toFixed(0)} centipawns per move on average. ${botName} finished with ${botAccuracy.toFixed(0)}% accuracy.`,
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
    if (counts.best >= 3) strengths.push(`You matched Stockfish first choice ${counts.best} time${counts.best === 1 ? '' : 's'}.`);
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
    if (inaccuracyCount > 0) weaknesses.push(`${inaccuracyCount} inaccurac${inaccuracyCount === 1 ? 'y' : 'ies'} (the right piece moved to the wrong square).`);
    if (counts.miss > 0) weaknesses.push(`${counts.miss} missed free piece${counts.miss === 1 ? '' : 's'} or pawn${counts.miss === 1 ? '' : 's'}.`);
    const worst = [...player].sort((a, b) => b.cpl - a.cpl).find((a) => a.cls === 'blunder' || a.cls === 'mistake');
    if (worst) {
      const bestSan = bestSanFor(positions[worst.ply] ?? positions[0], analysis.bestMoves[worst.ply] ?? '');
      weaknesses.push(
        `Move ${moveLabel(worst.ply + 1, worst.san)} was the costliest: about ${pawns(worst.cpl)} pawns lost${bestSan ? `; Stockfish preferred ${bestSan}` : ''}.`,
      );
    }
    const midErrors = player.filter((a) => a.ply >= 20 && a.ply < movesSan.length - 14 && (a.cls === 'blunder' || a.cls === 'mistake')).length;
    if (midErrors >= 2) weaknesses.push(`${midErrors} of your serious errors came in the middlegame (moves 11 to ${Math.max(11, totalMoves - 7)}).`);
    if (weaknesses.length === 0) weaknesses.push('No clear weaknesses: almost every move stayed close to Stockfish best.');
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
