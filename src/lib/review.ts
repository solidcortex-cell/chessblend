import { Chess } from 'chess.js';
import type { Color, GameAnalysis, MoveAssessment, MoveClass } from '../types';
import { formatEval, replayMoves, uciToMove } from './chess';
import { moveLabel } from './explain';

export interface ReviewItem {
  /** 1-based ply number. */
  ply: number;
  moveLabel: string;
  san: string;
  cls: MoveClass;
  cpl: number;
  side: 'player' | 'bot';
  note: string;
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
  accuracy: number;
  acpl: number;
  moves: number;
  bestMoves: number;
  botName: string;
  botAccuracy: number;
  botAcpl: number;
  counts: Record<MoveClass, number>;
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

function itemNote(a: MoveAssessment, bestSan: string | null, botName?: string): string {
  const pawns = (a.cpl / 100).toFixed(1);
  switch (a.cls) {
    case 'brilliant':
      return `Sound sacrifice that keeps a winning position (${formatEval(a.evalAfter)}).`;
    case 'best':
      return 'Stockfish top choice.';
    case 'excellent':
      return `Very close to best${bestSan ? ` (${bestSan})` : ''}; loses almost nothing.`;
    case 'good':
      return `Solid move${bestSan ? `; Stockfish preferred ${bestSan}` : ''}; about ${pawns} pawns below best.`;
    case 'inaccuracy':
      return `Slightly imprecise; Stockfish preferred ${bestSan ?? 'another move'} (about ${pawns} pawns).`;
    case 'mistake':
      return `Mistake; Stockfish preferred ${bestSan ?? 'another move'} (about ${pawns} pawns).`;
    default:
      return `${botName ? `${botName} blundered` : 'Blunder'}: about ${pawns} pawns lost; Stockfish preferred ${bestSan ?? 'another move'}.`;
  }
}

/**
 * Build the bot's post-game review from a finished game analysis. Every line
 * comes from the engine assessments; nothing is invented.
 */
export function buildGameReview(input: {
  analysis: GameAnalysis;
  movesSan: string[];
  playerColor: Color;
  botName: string;
  resultTitle: string;
  resultReason: string;
  openingName?: string | null;
}): GameReview {
  const { analysis, movesSan, playerColor, botName } = input;
  const botColor: Color = playerColor === 'w' ? 'b' : 'w';
  const player = analysis.assessments[playerColor];
  const bot = analysis.assessments[botColor];
  const summary = analysis.summary[playerColor];
  const botSummary = analysis.summary[botColor];
  const positions = replayMoves(movesSan).positions;

  const counts: Record<MoveClass, number> = {
    brilliant: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };
  for (const a of player) counts[a.cls]++;

  const toItem = (a: MoveAssessment, side: 'player' | 'bot'): ReviewItem => {
    const bestSan = bestSanFor(positions[a.ply] ?? positions[0], analysis.bestMoves[a.ply] ?? '');
    return {
      ply: a.ply + 1,
      moveLabel: moveLabel(a.ply + 1, a.san),
      san: a.san,
      cls: a.cls,
      cpl: a.cpl,
      side,
      note: side === 'player' ? itemNote(a, bestSan) : itemNote(a, bestSan, botName),
    };
  };

  const playerItems = player.map((a) => toItem(a, 'player'));
  const botItems = bot.map((a) => toItem(a, 'bot'));
  const allItems = [...playerItems, ...botItems];

  const n = player.length;
  const pawns = (v: number) => `${(v / 100).toFixed(1)}`;
  const accuracy = summary?.accuracy ?? 0;
  const acpl = summary?.acpl ?? 0;
  const botAccuracy = botSummary?.accuracy ?? 0;
  const botAcpl = botSummary?.acpl ?? 0;
  const blunderCount = counts.blunder;
  const mistakeCount = counts.mistake;
  const inaccuracyCount = counts.inaccuracy;
  const clean = counts.best + counts.excellent;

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
    if (clean > 0) strengths.push(`${clean} of your ${n} moves (${pct(clean, n)}) were best or excellent.`);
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
    if (inaccuracyCount > 0) weaknesses.push(`${inaccuracyCount} inaccurac${inaccuracyCount === 1 ? 'y' : 'ies'} (moves 0.5 to 1.0 pawns below Stockfish best).`);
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
