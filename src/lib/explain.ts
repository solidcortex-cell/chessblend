import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color, MoveClass } from '../types';
import { PIECE_NAMES, clamp, formatEval, seeGain, uciToMove } from './chess';
import {
  MATE_CP,
  classifyMove,
  type PositionEvaluator,
} from './analysis';

export type ChessPrinciple =
  | 'king-safety'
  | 'development'
  | 'centre-control'
  | 'material'
  | 'initiative'
  | 'piece-activity'
  | 'pressure'
  | 'endgame-technique'
  | 'pawn-structure'
  | 'sacrifice'
  | 'promotion'
  | 'mating-attack'
  | 'piece-improvement';

export const CHESS_PRINCIPLE_LABEL: Record<ChessPrinciple, string> = {
  'king-safety': 'King safety',
  development: 'Development',
  'centre-control': 'Control the centre',
  material: 'Material gain',
  initiative: 'Initiative and forcing play',
  'piece-activity': 'Piece activity',
  pressure: 'Pressure and threats',
  'endgame-technique': 'Endgame technique',
  'pawn-structure': 'Pawn structure and space',
  sacrifice: 'Sacrifice for the initiative',
  promotion: 'Pawn promotion',
  'mating-attack': 'Mating attack',
  'piece-improvement': 'Piece improvement',
};

export interface MoveExplanation {
  /** 1-based ply number. */
  ply: number;
  san: string;
  turn: Color;
  /** e.g. "12. Nf3" or "12... Nf3". */
  moveLabel: string;
  /** Plain description of what the move does on the board. */
  surface: string;
  /** Strategic purpose plus the Stockfish check. */
  deeper: string;
  opening?: string;
  /** Centipawns from the mover's point of view. */
  evalBefore: number;
  evalAfter: number;
  cpl: number;
  cls: MoveClass;
  /** Chess principle that the move follows. */
  principle: ChessPrinciple;
  bestSan: string | null;
  sacrifice: boolean;
}

export const MOVE_CLASS_LABEL: Record<MoveClass, string> = {
  brilliant: 'Brilliant',
  best: 'Best move',
  excellent: 'Excellent',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

export function moveLabel(ply: number, san: string): string {
  if (ply % 2 === 1) return `${(ply + 1) / 2}. ${san}`;
  return `${ply / 2}... ${san}`;
}

const CENTRE = new Set(['d4', 'e4', 'd5', 'e5']);
const NEAR_CENTRE = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'f4', 'c5', 'f5', 'c6', 'd6', 'e6', 'f6']);

function sideName(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

function otherSide(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function pieceName(type: PieceSymbol): string {
  return PIECE_NAMES[type].toLowerCase();
}

function openFileFor(fen: string, file: string): boolean {
  const board = fen.split(' ')[0];
  const col = file.charCodeAt(0) - 97;
  let pawns = 0;
  for (const row of board.split('/')) {
    let index = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        index += Number(ch);
        continue;
      }
      if (index === col && (ch === 'p' || ch === 'P')) pawns++;
      index++;
    }
  }
  return pawns === 0;
}

function attackTargets(chess: Chess, square: Square, mover: Color): string[] {
  const targets: string[] = [];
  for (const candidate of chess.moves({ verbose: true })) {
    if (candidate.from !== square || candidate.color !== mover || !candidate.captured) continue;
    const piece = chess.get(candidate.to);
    if (!piece || piece.color !== otherSide(mover) || piece.type === 'k') continue;
    targets.push(`the ${pieceName(piece.type)} on ${candidate.to}`);
  }
  return [...new Set(targets)];
}

function materialFor(fen: string, color: Color): number {
  const board = fen.split(' ')[0];
  const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  let total = 0;
  for (const ch of board) {
    const lower = ch.toLowerCase();
    if (!(lower in values)) continue;
    if ((color === 'w' && ch === ch.toUpperCase()) || (color === 'b' && ch === ch.toLowerCase())) total += values[lower];
  }
  return total;
}

function joinTargets(targets: string[]): string {
  if (!targets.length) return '';
  const unique = [...new Set(targets)].slice(0, 2);
  return unique.length === 1 ? unique[0] : `${unique[0]} and ${unique[1]}`;
}

function describeSurface(
  before: Chess,
  after: Chess,
  move: Move,
  fenAfter: string,
): string {
  const mover = move.color;
  const opponent = otherSide(mover);
  const victim = before.get(move.to as Square);
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const isMate = move.san.includes('#');
  const isCheck = !isMate && move.san.includes('+');
  const sentences: string[] = [];

  if (isCastle) {
    const side = move.flags.includes('k') ? 'kingside' : 'queenside';
    sentences.push(
      `Castles ${side}: the king goes to ${move.to} and the rook joins the centre${isCheck ? ', and the rook gives check' : ''}.`,
    );
  } else if (move.promotion) {
    sentences.push(
      `Promotes the ${move.from} pawn to a ${pieceName(move.promotion)} on ${move.to}${victim ? `, taking the ${pieceName(victim.type)} there` : ''}.`,
    );
  } else if (victim) {
    sentences.push(`Captures the ${sideName(opponent).toLowerCase()} ${pieceName(victim.type)} on ${move.to} with the ${pieceName(move.piece)} from ${move.from}.`);
  } else if (move.piece === 'p') {
    if (CENTRE.has(move.to)) sentences.push(`Pushes the pawn from ${move.from} to ${move.to} and takes space in the centre.`);
    else if (NEAR_CENTRE.has(move.to)) sentences.push(`Advances the pawn from ${move.from} to ${move.to} toward the centre.`);
    else sentences.push(`Advances the pawn from ${move.from} to ${move.to}.`);
  } else if (move.piece === 'n') {
    sentences.push(`Moves the knight from ${move.from} to ${move.to}${NEAR_CENTRE.has(move.to) ? ', closer to the centre' : ''}.`);
  } else if (move.piece === 'b') {
    sentences.push(`Moves the bishop from ${move.from} to ${move.to}.`);
  } else if (move.piece === 'r') {
    const open = openFileFor(fenAfter, move.to[0]);
    sentences.push(`Moves the rook from ${move.from} to ${move.to}${open ? ' on an open file' : ''}.`);
  } else if (move.piece === 'q') {
    sentences.push(`Moves the queen from ${move.from} to ${move.to}.`);
  } else {
    sentences.push(`Moves the king from ${move.from} to ${move.to}.`);
  }

  if (isMate) sentences.push('Checkmate: the opposing king has no legal reply.');
  else if (isCheck) sentences.push(`Gives check to the ${sideName(opponent).toLowerCase()} king.`);

  if (!isMate && !isCastle) {
    const targets = attackTargets(after, move.to as Square, mover);
    if (targets.length) {
      const label = joinTargets(targets);
      sentences.push(`The ${pieceName(move.piece)} now attacks ${label}.`);
    }
  }
  return sentences.join(' ');
}

function classifyPrinciple(args: {
  after: Chess;
  move: Move;
  fenAfter: string;
  ply: number;
  materialGain: number;
  sacrifice: boolean;
  cpl: number;
}): ChessPrinciple {
  const { after, move, fenAfter, ply, materialGain, sacrifice, cpl } = args;
  const mover = move.color;
  const phase = ply >= 24 && materialFor(fenAfter, 'w') + materialFor(fenAfter, 'b') <= 30 ? 'endgame' : ply < 20 ? 'opening' : 'middlegame';
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const backRank = mover === 'w' ? '1' : '8';
  const developed = move.from[1] === backRank && (move.piece === 'n' || move.piece === 'b');
  const isMate = move.san.includes('#');
  const isCheck = !isMate && move.san.includes('+');

  if (isMate) return 'mating-attack';
  if (sacrifice && cpl <= 20) return 'sacrifice';
  if (move.promotion) return 'promotion';
  if (isCastle) return 'king-safety';
  if (isCheck) return 'initiative';
  if (materialGain >= 2) return 'material';
  if (developed && phase === 'opening') return 'development';
  if (move.piece === 'p' && CENTRE.has(move.to)) return 'centre-control';
  if (move.piece === 'r' && openFileFor(fenAfter, move.to[0])) return 'piece-activity';
  if (phase === 'endgame' && (move.piece === 'k' || move.piece === 'p')) return 'endgame-technique';
  if (attackTargets(after, move.to as Square, mover).length) return 'pressure';
  if ((move.piece === 'q' || move.piece === 'n' || move.piece === 'b') && NEAR_CENTRE.has(move.to)) return 'centre-control';
  if (move.piece === 'p') return 'pawn-structure';
  return 'piece-improvement';
}

/**
 * Classify the chess principle behind a move using only board features.
 * This is the same tag used by the move explanation, without a Stockfish
 * search, so analysis panels can show it immediately.
 */
export function principleForMove(fenBefore: string, uci: string, ply: number): ChessPrinciple | null {
  try {
    const before = new Chess(fenBefore);
    const beforeFen = before.fen();
    const mover = before.turn();
    const move = before.move(uciToMove(uci));
    const after = new Chess(before.fen());
    const fenAfter = after.fen();
    const materialGain = Math.round((materialFor(fenAfter, mover) - materialFor(beforeFen, mover)) * 10) / 10;
    const sacrifice = !after.isCheckmate() && seeGain(fenAfter, move.to as Square) >= 1.5;
    return classifyPrinciple({ after, move, fenAfter, ply, materialGain, sacrifice, cpl: 0 });
  } catch {
    return null;
  }
}

function describeIntent(
  after: Chess,
  move: Move,
  fenAfter: string,
  ply: number,
  materialGain: number,
): string {
  const mover = move.color;
  const phase = ply >= 24 && materialFor(fenAfter, 'w') + materialFor(fenAfter, 'b') <= 30 ? 'endgame' : ply < 20 ? 'opening' : 'middlegame';
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const backRank = mover === 'w' ? '1' : '8';
  const developed = move.from[1] === backRank && (move.piece === 'n' || move.piece === 'b');

  if (isCastle) return 'The deeper idea is king safety: the king leaves the centre and the rook is ready to defend or attack.';
  if (move.promotion) return 'The deeper idea is conversion: the new piece turns the pawn into a decisive force.';
  if (move.san.includes('#')) return 'The deeper idea is the mating net: every escape square and block is covered.';
  if (move.san.includes('+')) return 'The deeper idea is forcing play: the check limits the opponent to a few replies.';
  if (materialGain >= 2) return `The deeper idea is material: the move wins about ${materialGain} points of material.`;
  if (developed && phase === 'opening') {
    return `The deeper idea is development: the ${pieceName(move.piece)} leaves the back rank, aims at the centre, and helps the king get castled.`;
  }
  if (move.piece === 'p' && CENTRE.has(move.to)) {
    return 'The deeper idea is space and the centre: the pawn takes squares away from the opponent and opens lines for the pieces.';
  }
  if (move.piece === 'r' && openFileFor(fenAfter, move.to[0])) {
    return 'The deeper idea is piece activity: the rook takes an open file, where it can press on the opponent camp.';
  }
  if (phase === 'endgame' && (move.piece === 'k' || move.piece === 'p')) {
    return 'The deeper idea is endgame technique: the king and pawns gain ground while the opponent has little counterplay.';
  }
  const targets = attackTargets(after, move.to as Square, mover);
  if (targets.length) {
    return `The deeper idea is pressure: the ${pieceName(move.piece)} attacks ${joinTargets(targets)}, so the opponent may have to spend a move on defence.`;
  }
  if (move.piece === 'q' && NEAR_CENTRE.has(move.to)) {
    return 'The deeper idea is central control: the queen stands actively and watches several parts of the board.';
  }
  if (move.piece === 'n' && NEAR_CENTRE.has(move.to)) {
    return 'The deeper idea is central control: the knight from the centre reaches more squares and supports both wings.';
  }
  if (move.piece === 'b' && NEAR_CENTRE.has(move.to)) {
    return 'The deeper idea is the long diagonal: the bishop aims through the centre toward the opponent king.';
  }
  return `The deeper idea is improvement: the ${pieceName(move.piece)} gets a more useful square without weakening the ${sideName(mover).toLowerCase()} position.`;
}

/**
 * Deeper idea for a move made by the bot. The wording links the concrete move
 * to grandmaster theory (centre, development, initiative, endgame technique)
 * and to the bot's reckless, ruthless style: it takes space, gives material
 * for the attack, and keeps the opponent under pressure. Stockfish still
 * supplies the verdict that follows this text.
 */
function describeBotTheory(args: {
  after: Chess;
  move: Move;
  fenAfter: string;
  ply: number;
  materialGain: number;
  sacrifice: boolean;
  moverName: string;
}): string {
  const { after, move, fenAfter, ply, materialGain, sacrifice, moverName } = args;
  const mover = move.color;
  const name = moverName || 'The bot';
  const isMate = move.san.includes('#');
  const isCheck = !isMate && move.san.includes('+');
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const phase = ply >= 24 && materialFor(fenAfter, 'w') + materialFor(fenAfter, 'b') <= 30 ? 'endgame' : ply < 20 ? 'opening' : 'middlegame';
  const backRank = mover === 'w' ? '1' : '8';
  const developed = move.from[1] === backRank && (move.piece === 'n' || move.piece === 'b');
  const targets = attackTargets(after, move.to as Square, mover);
  const targetLabel = joinTargets(targets);

  let theory: string;
  let style: string;

  if (isMate) {
    theory = 'Grandmaster theory: a mating net ends the game when every escape square and block is covered.';
    style = `${name} attacks recklessly: every piece joins the chase, and the king has no safe square.`;
  } else if (sacrifice) {
    theory = 'Grandmaster theory: material is only a tool; the initiative and the attack can be worth more than a piece or a pawn.';
    style = `Reckless sacrifice: ${name} gives material on purpose to keep the attack and the winning position.`;
  } else if (move.promotion) {
    theory = 'Endgame theory: a passed pawn is a future queen; promotion turns the pawn into a decisive piece.';
    style = `Ruthless conversion: ${name} pushes the pawn home and does not stop to defend.`;
  } else if (isCheck) {
    theory = 'Grandmaster theory: a check is the most forcing move; it takes the initiative and cuts the reply to a few moves.';
    style = `Ruthless tempo: ${name} checks to keep you on the back foot.`;
  } else if (isCastle) {
    theory = 'Grandmaster theory: king safety comes first; castle early so the king is safe and the rook is ready.';
    style = `Ruthless defence: ${name} takes the king out of the centre before the attack begins.`;
  } else if (materialGain >= 2) {
    theory = 'Grandmaster theory: take material when it does not cost the initiative.';
    style = `Ruthless: ${name} takes the material at once and asks you to prove compensation.`;
  } else if (developed && phase === 'opening') {
    theory = 'Opening theory: develop a piece toward the centre and castle early; do not move the same piece twice without a reason.';
    style = `Reckless speed: ${name} brings the ${pieceName(move.piece)} out fast and dares you to punish it.`;
  } else if (move.piece === 'p' && CENTRE.has(move.to)) {
    theory = 'Classical theory (Steinitz): the side that controls the centre gets more space and more lines for its pieces.';
    style = `Reckless space-grab: ${name} takes the centre at once and invites a fight.`;
  } else if (move.piece === 'r' && openFileFor(fenAfter, move.to[0])) {
    theory = 'Grandmaster theory: rooks belong on open files, where they press on pawns and invade the seventh rank.';
    style = `Ruthless pressure: ${name} puts the rook on the open file and aims at your camp.`;
  } else if (phase === 'endgame' && (move.piece === 'k' || move.piece === 'p')) {
    theory = 'Endgame theory (Nimzowitsch): the king is a fighting piece; activate it and push the pawns.';
    style = `Ruthless technique: ${name} gains ground and gives you no counterplay.`;
  } else if (targets.length) {
    theory = 'Grandmaster theory (Nimzowitsch): a threat ties down a defender; every piece should have a clear job.';
    style = `Reckless pressure: ${name} attacks ${targetLabel} and makes you spend a move on defence.`;
  } else if (move.piece === 'n' && NEAR_CENTRE.has(move.to)) {
    theory = 'Grandmaster theory: a knight in the centre reaches more squares and supports both wings.';
    style = `Ruthless activity: ${name} puts the knight where it can jump into your camp.`;
  } else if (move.piece === 'b' && NEAR_CENTRE.has(move.to)) {
    theory = 'Grandmaster theory: a bishop on a long diagonal eyes the enemy king and the weak squares around it.';
    style = `Reckless aim: ${name} points the bishop at your king and dares you to block the diagonal.`;
  } else if (move.piece === 'q' && NEAR_CENTRE.has(move.to)) {
    theory = 'Grandmaster theory: the queen is strongest when it stands active and watches several parts of the board.';
    style = `Reckless aggression: ${name} centralises the queen and looks for threats on both wings.`;
  } else {
    theory = 'Grandmaster theory: improve your worst-placed piece and keep every piece active.';
    style = `Ruthless pragmatism: ${name} improves the ${pieceName(move.piece)} without giving you a target.`;
  }

  return `${theory} ${style}`;
}

function engineSentence(
  isBest: boolean,
  cls: MoveClass,
  cpl: number,
  bestSan: string | null,
  evalBefore: number,
  evalAfter: number,
  mover: Color,
  depth: number,
  sacrifice: boolean,
): string {
  const pawns = (cpl / 100).toFixed(1);
  const evalText = `After the move Stockfish (depth ${depth}) gives ${formatEval(evalAfter)} for ${sideName(mover)}${evalBefore >= 9000 && evalAfter >= 9000 ? ' (forced mate)' : ''}.`;
  let verdict: string;
  switch (cls) {
    case 'brilliant':
      verdict = 'It is a sound sacrifice: material goes back, but the position stays winning.';
      break;
    case 'best':
      verdict = isBest ? 'This is Stockfish first choice.' : 'This is the engine top choice.';
      break;
    case 'excellent':
      verdict = `Excellent. It loses almost nothing (about ${pawns} pawns) against Stockfish best${bestSan ? ` (${bestSan})` : ''}.`;
      break;
    case 'good':
      verdict = `Solid. It is about ${pawns} pawns below Stockfish best${bestSan ? ` (${bestSan})` : ''}, but it keeps the position healthy.`;
      break;
    case 'inaccuracy':
      verdict = `Slightly imprecise. Stockfish preferred ${bestSan ?? 'another move'}; this costs about ${pawns} pawns.`;
      break;
    case 'mistake':
      verdict = `A mistake. Stockfish preferred ${bestSan ?? 'another move'}; this costs about ${pawns} pawns.`;
      break;
    default:
      verdict = `A blunder. Stockfish preferred ${bestSan ?? 'another move'}; this costs about ${pawns} pawns.`;
      break;
  }
  const sacNote = sacrifice && cls !== 'brilliant' ? ' It gives material away without enough compensation.' : '';
  return `${verdict}${sacNote} ${evalText}`;
}

export interface BrilliantExplanation {
  /** e.g. "11. Qxh7+!!". */
  moveLabel: string;
  mover: Color;
  /** What the move does on the board. */
  surface: string;
  /** Why the engine graded this move brilliant. */
  why: string;
  /** Stockfish verdict sentence when the analysis values are known. */
  engine: string;
  /** Material offered on the destination square, in pawns. */
  seeSacrifice: number;
  /** Chess principle that the move follows. */
  principle: ChessPrinciple;
}

/**
 * Build the text explanation for a move that already has an engine verdict of
 * "brilliant". It uses the stored analysis values and the same board wording
 * as the move explanation balloon, so it never invents a line.
 */
export function describeBrilliantMove(input: {
  fenBefore: string;
  uci: string;
  ply: number;
  evalBefore?: number | null;
  evalAfter?: number | null;
  cpl?: number | null;
  depth?: number | null;
}): BrilliantExplanation | null {
  try {
    const board = new Chess(input.fenBefore);
    const mover = board.turn();
    const before = new Chess(board.fen());
    const move = board.move(uciToMove(input.uci));
    const after = new Chess(board.fen());
    const surface = describeSurface(before, after, move, after.fen());
    const seeSacrifice = Math.round(seeGain(after.fen(), move.to as Square) * 10) / 10;
    const materialGain = Math.round((materialFor(after.fen(), mover) - materialFor(before.fen(), mover)) * 10) / 10;
    const principle = classifyPrinciple({
      after,
      move,
      fenAfter: after.fen(),
      ply: input.ply,
      materialGain,
      sacrifice: seeSacrifice >= 1,
      cpl: input.cpl ?? 0,
    });
    const sacPawns = seeSacrifice >= 0.5 ? Math.max(1, seeSacrifice) : 0;
    const sacText =
      sacPawns > 0
        ? `It gives up about ${sacPawns === 1 ? '1 pawn' : `${Number.isInteger(sacPawns) ? sacPawns : sacPawns.toFixed(1)} pawns`} of material on ${move.to} by static exchange.`
        : 'It puts material at risk on purpose.';
    const hasAfter = typeof input.evalAfter === 'number' && Number.isFinite(input.evalAfter);
    const why = hasAfter
      ? `${sacText} Stockfish still gives ${formatEval(input.evalAfter as number)} for ${sideName(mover)} after the move${(input.evalAfter as number) >= 100 ? ', so the sacrifice keeps a winning position' : ''}. A sound sacrifice that keeps the evaluation is graded brilliant.`
      : `${sacText} The engine check graded this sacrifice brilliant because it keeps the evaluation.`;
    const hasEngine =
      typeof input.evalBefore === 'number' &&
      typeof input.evalAfter === 'number' &&
      typeof input.depth === 'number' &&
      input.depth > 0;
    const engine = hasEngine
      ? engineSentence(false, 'brilliant', input.cpl ?? 0, null, input.evalBefore as number, input.evalAfter as number, mover, input.depth as number, true)
      : '';
    return { moveLabel: `${moveLabel(input.ply, move.san)}!!`, mover, surface, why, engine, seeSacrifice, principle };
  } catch {
    return null;
  }
}

/**
 * Explain one move with two layers: a concrete surface description and a
 * deeper strategic idea checked by Stockfish. The engine supplies the
 * evaluations and best move; the wording comes from board features, so it
 * never invents a line that is not on the board.
 */
export async function explainMove(input: {
  fenBefore: string;
  san: string;
  uci: string;
  ply: number;
  openingName?: string | null;
  /** Set to 'bot' for moves from the bot. It adds the theory and style layer. */
  mover?: 'player' | 'bot';
  /** Bot name used in the bot explanation, e.g. "Mikhail Tal". */
  moverName?: string;
  evaluate: PositionEvaluator;
  depth?: number;
}): Promise<MoveExplanation> {
  const depth = input.depth ?? 9;
  const boardBefore = new Chess(input.fenBefore);
  const mover = boardBefore.turn();
  const beforeFen = boardBefore.fen();
  const move = boardBefore.move(uciToMove(input.uci));
  const fenAfter = boardBefore.fen();
  const boardAfter = new Chess(fenAfter);

  const beforeEval = await input.evaluate(input.fenBefore, depth);
  let afterRaw: number;
  if (boardAfter.isCheckmate()) afterRaw = -MATE_CP; // the side to move is mated
  else if (
    boardAfter.isStalemate() ||
    boardAfter.isInsufficientMaterial() ||
    boardAfter.isDrawByFiftyMoves() ||
    boardAfter.isThreefoldRepetition()
  ) {
    afterRaw = 0;
  } else {
    const afterEval = await input.evaluate(fenAfter, depth);
    afterRaw = afterEval.cp;
  }

  const evalBefore = clamp(Math.round(beforeEval.cp), -MATE_CP, MATE_CP);
  const evalAfter = clamp(-Math.round(afterRaw), -MATE_CP, MATE_CP);
  const cpl = clamp(evalBefore - evalAfter, 0, 1000);
  const bestUci = beforeEval.bestMove && beforeEval.bestMove !== '(none)' ? beforeEval.bestMove : '';
  const isBest = bestUci !== '' && bestUci === input.uci;
  let cls: MoveClass = classifyMove(cpl, isBest);
  const sacrifice = !boardAfter.isCheckmate() && seeGain(fenAfter, move.to as Square) >= 1.5;
  if (sacrifice && cpl <= 20 && evalAfter >= 100) cls = 'brilliant';

  let bestSan: string | null = null;
  if (bestUci) {
    try {
      bestSan = new Chess(input.fenBefore).move(uciToMove(bestUci)).san;
    } catch {
      bestSan = null;
    }
  }

  const materialGain = Math.round((materialFor(fenAfter, mover) - materialFor(beforeFen, mover)) * 10) / 10;
  const principle = classifyPrinciple({ after: boardAfter, move, fenAfter, ply: input.ply, materialGain, sacrifice, cpl });
  const surface = describeSurface(new Chess(beforeFen), boardAfter, move, fenAfter);
  const intent =
    input.mover === 'bot'
      ? describeBotTheory({
          after: boardAfter,
          move,
          fenAfter,
          ply: input.ply,
          materialGain,
          sacrifice,
          moverName: input.moverName ?? 'The bot',
        })
      : describeIntent(boardAfter, move, fenAfter, input.ply, materialGain);
  const engine = engineSentence(isBest, cls, cpl, bestSan, evalBefore, evalAfter, mover, depth, sacrifice);
  const openingLead =
    input.openingName && input.ply <= 24 ? `This position comes from the ${input.openingName}. ` : '';
  const deeper = `${openingLead}${intent} ${engine}`;

  return {
    ply: input.ply,
    san: move.san,
    turn: mover,
    moveLabel: moveLabel(input.ply, move.san),
    surface,
    deeper,
    opening: input.openingName ?? undefined,
    evalBefore,
    evalAfter,
    cpl,
    cls,
    principle,
    bestSan,
    sacrifice,
  };
}
