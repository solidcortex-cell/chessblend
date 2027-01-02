import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color, MoveClass } from '../types';
import { PIECE_VALUES, clamp, seeGain, uciToMove } from './chess';
import { getLegendVoice } from './legendVoice';
import { MATE_CP, classifyMove, type PositionEvaluator } from './analysis';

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
  /** Short reason why the move is good or bad, plus the engine check. */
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
  /** Best move found by Reckless for the position before this move. */
  bestUci: string;
  /** True when this move matches Reckless's best move. */
  isBest: boolean;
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
  return { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }[type];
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

/** Opponent pieces the moved piece can capture from its new square. */
function attackTargets(chess: Chess, square: Square, mover: Color): string[] {
  // chess.moves() lists moves for the side to move only. After a move it is the
  // opponent's turn, so probe a copy with the mover on move to list its captures.
  let probe = chess;
  if (chess.turn() !== mover) {
    const parts = chess.fen().split(' ');
    parts[1] = mover;
    parts[3] = '-';
    try {
      probe = new Chess(parts.join(' '));
    } catch {
      return [];
    }
  }
  const targets: string[] = [];
  for (const candidate of probe.moves({ verbose: true })) {
    if (candidate.from !== square || candidate.color !== mover || !candidate.captured) continue;
    const piece = probe.get(candidate.to);
    if (!piece || piece.color !== otherSide(mover) || piece.type === 'k') continue;
    targets.push(`the ${pieceName(piece.type)} on ${candidate.to}`);
  }
  return [...new Set(targets)];
}

/** True when the side still has castling rights on at least one wing. */
function canCastle(fen: string, color: Color): boolean {
  const rights = fen.split(' ')[2] ?? '-';
  return color === 'w' ? rights.includes('K') || rights.includes('Q') : rights.includes('k') || rights.includes('q');
}

/**
 * Net material change for the move in pawns. It counts the captured piece and
 * any promotion, then subtracts what the opponent can win by capturing on the
 * destination square. A defended capture therefore shows as a trade, not a win.
 */
function moveMaterialGain(move: Move, fenAfter: string): number {
  let gain = 0;
  if (move.captured) gain += PIECE_VALUES[move.captured];
  if (move.promotion) gain += PIECE_VALUES[move.promotion] - 1;
  if (move.captured || move.promotion) gain -= Math.max(0, seeGain(fenAfter, move.to as Square));
  return Math.round(gain * 10) / 10;
}

/** Material value for one side, measured in pawns. */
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

/** Squares a pawn controls after it moves to `square`. */
function pawnControlSquares(square: Square, color: Color): string[] {
  const file = square.charCodeAt(0);
  const rank = Number(square[1]) + (color === 'w' ? 1 : -1);
  if (rank < 1 || rank > 8) return [];
  const squares: string[] = [];
  for (const delta of [-1, 1]) {
    const nextFile = file + delta;
    if (nextFile >= 97 && nextFile <= 104) squares.push(`${String.fromCharCode(nextFile)}${rank}`);
  }
  return squares;
}

function onLongDiagonal(square: Square): boolean {
  const fileIndex = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return fileIndex === rank - 1 || fileIndex + rank === 8;
}

type Phase = 'opening' | 'middlegame' | 'endgame';

function phaseFor(fenAfter: string, ply: number): Phase {
  if (ply >= 24 && materialFor(fenAfter, 'w') + materialFor(fenAfter, 'b') <= 30) return 'endgame';
  return ply < 20 ? 'opening' : 'middlegame';
}

function pawnsText(pawns: number): string {
  const value = Math.round(pawns * 10) / 10;
  return `${Number.isInteger(value) ? value : value.toFixed(1)} pawn${value === 1 ? '' : 's'}`;
}

/** Centipawn loss as pawns, e.g. 320 -> "3.2". */
function pawnsLost(cpl: number): string {
  return (cpl / 100).toFixed(1);
}

/** Short chess.com-style judgement from the mover's point of view. */
function advantageText(evalForMover: number, mover: Color): string {
  const side = sideName(mover);
  const opp = sideName(otherSide(mover));
  if (evalForMover >= 9000) return `${side} has a forced mate.`;
  if (evalForMover <= -9000) return `${opp} has a forced mate.`;
  if (evalForMover >= 300) return `${side} is winning.`;
  if (evalForMover >= 100) return `${side} is clearly better.`;
  if (evalForMover >= 30) return `${side} is slightly better.`;
  if (evalForMover <= -300) return `${opp} is winning.`;
  if (evalForMover <= -100) return `${opp} is clearly better.`;
  if (evalForMover <= -30) return `${opp} is slightly better.`;
  return 'The position is roughly equal.';
}

/** What the move does on the board, in one or two short sentences. */
function describeSurface(before: Chess, move: Move, fenAfter: string, ply: number): string {
  const mover = move.color;
  const opponent = otherSide(mover);
  const victim = before.get(move.to as Square);
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const isMate = move.san.includes('#');
  const isCheck = !isMate && move.san.includes('+');
  const homeRank = mover === 'w' ? '1' : '8';
  const isDevelop = (move.piece === 'n' || move.piece === 'b') && move.from[1] === homeRank;
  let text: string;

  if (isCastle) {
    const side = move.flags.includes('k') ? 'kingside' : 'queenside';
    const rookTo = `${side === 'kingside' ? 'f' : 'd'}${move.to[1]}`;
    text = `Castles ${side}. The king moves to ${move.to}, and the rook moves to ${rookTo}.`;
  } else if (move.promotion) {
    text = victim
      ? `Captures the ${sideName(opponent).toLowerCase()} ${pieceName(victim.type)} on ${move.to} and promotes the pawn to a ${pieceName(move.promotion)}.`
      : `Promotes the pawn on ${move.to} to a ${pieceName(move.promotion)}.`;
  } else if (move.flags.includes('e')) {
    text = `Captures the pawn en passant on ${move.to} with the pawn.`;
  } else if (victim) {
    text = `Captures the ${sideName(opponent).toLowerCase()} ${pieceName(victim.type)} on ${move.to} with the ${pieceName(move.piece)}.`;
  } else if (move.piece === 'p') {
    const control = pawnControlSquares(move.to as Square, mover);
    text = `Moves the pawn to ${move.to}.${control.length ? ` It controls ${joinTargets(control)}.` : ''}`;
  } else if (move.piece === 'n') {
    text = `${isDevelop ? 'Develops' : 'Moves'} the knight to ${move.to}${NEAR_CENTRE.has(move.to) ? ', near the centre' : ''}.`;
  } else if (move.piece === 'b') {
    text = `${isDevelop ? 'Develops' : 'Moves'} the bishop to ${move.to}${onLongDiagonal(move.to as Square) ? ' on a long diagonal' : ''}.`;
  } else if (move.piece === 'r') {
    text = openFileFor(fenAfter, move.to[0])
      ? `Moves the rook to the open file on ${move.to}.`
      : `Moves the rook to ${move.to}.`;
  } else if (move.piece === 'q') {
    text = `Moves the queen to ${move.to}.`;
  } else {
    text = phaseFor(fenAfter, ply) === 'endgame'
      ? `Moves the king to ${move.to} to help in the endgame.`
      : `Moves the king to ${move.to}.`;
  }

  if (isMate) return `${text} Checkmate. The king has no legal reply.`;
  if (isCheck) return `${text} It gives check.`;
  return text;
}

/** One or two short sentences on why a sound move works. */
function movePurpose(args: {
  after: Chess;
  move: Move;
  fenAfter: string;
  ply: number;
  materialGain: number;
  sacrifice: boolean;
}): string[] {
  const { after, move, fenAfter, ply, materialGain, sacrifice } = args;
  const mover = move.color;
  const isMate = move.san.includes('#');
  const isCheck = !isMate && move.san.includes('+');
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const homeRank = mover === 'w' ? '1' : '8';
  const isDevelop = (move.piece === 'n' || move.piece === 'b') && move.from[1] === homeRank;
  const targets = attackTargets(after, move.to as Square, mover);
  const targetText = joinTargets(targets);
  const phase = phaseFor(fenAfter, ply);
  const out: string[] = [];

  if (isMate) return ['Every escape square is covered.'];
  if (sacrifice) {
    const given = seeGain(fenAfter, move.to as Square);
    const captured = move.captured ? PIECE_VALUES[move.captured] : 0;
    const net = Math.max(0, given - captured);
    return [
      net >= 0.5
        ? `It sacrifices about ${pawnsText(net)} of material on ${move.to} to gain time and activity for the attack.`
        : `It offers the ${pieceName(move.piece)} on ${move.to} as a sacrifice to gain time and activity.`,
    ];
  }
  if (isCastle) return ['The king moves away from the centre, and the rook joins the game.'];
  if (move.promotion) return [`The new ${pieceName(move.promotion)} is a strong piece.`];

  if (materialGain >= 1) out.push(`It wins ${pawnsText(materialGain)} of material.`);
  if (targets.length) {
    out.push(
      materialGain >= 1
        ? `It also attacks ${targetText}.`
        : `It attacks ${targetText}.`,
    );
  }
  if (out.length === 0) {
    if (isCheck) out.push('The check forces a reply and keeps the initiative.');
    else if (move.piece === 'p' && CENTRE.has(move.to)) out.push('It takes space in the centre and gives your pieces more room.');
    else if (isDevelop) out.push(canCastle(fenAfter, mover) ? 'It brings a piece into play and keeps castling available.' : 'It brings a piece into play and fights for the centre.');
    else if (move.piece === 'r' && openFileFor(fenAfter, move.to[0])) out.push('The rook now controls the open file.');
    else if (phase === 'endgame' && move.piece === 'k') out.push('The king becomes active and helps the pawns.');
    else if (move.captured) out.push(`It trades the ${pieceName(move.captured)} and keeps the position simple.`);
    else if (move.piece === 'p') out.push('It takes space and changes the pawn structure.');
    else if (move.piece === 'n') out.push('The knight is more active here and controls useful squares.');
    else if (move.piece === 'b') out.push('The bishop has a better diagonal.');
    else if (move.piece === 'r') out.push('The rook is more active.');
    else if (move.piece === 'q') out.push('The queen is active and can move quickly to either side.');
    else out.push('The king is safer here.');
  }
  return out;
}

/** Short reason the engine's preferred move was better. */
function bestMoveIdea(fenBefore: string, uci: string): string | null {
  try {
    const before = new Chess(fenBefore);
    const mover = before.turn();
    const victim = before.get(uci.slice(2, 4) as Square);
    const move = before.move(uciToMove(uci));
    const after = new Chess(before.fen());
    const fenAfter = after.fen();
    const isCastle = move.flags.includes('k') || move.flags.includes('q');
    if (isCastle) return 'castles to safety';
    if (move.promotion) return 'promotes the pawn';
    if (move.san.includes('#')) return 'delivers checkmate';
    const gain = moveMaterialGain(move, fenAfter);
    if (victim) return gain >= 1 ? `wins the ${pieceName(victim.type)} on ${move.to}` : `takes the ${pieceName(victim.type)} on ${move.to}`;
    if (move.piece === 'p' && CENTRE.has(move.to)) return 'claims space in the centre';
    const homeRank = mover === 'w' ? '1' : '8';
    if ((move.piece === 'n' || move.piece === 'b') && move.from[1] === homeRank) {
      return `develops the ${pieceName(move.piece)} to ${move.to}`;
    }
    const targets = attackTargets(after, move.to as Square, mover);
    if (targets.length) return `attacks ${targets[0]}`;
    if (move.san.includes('+')) return 'gives check';
    if (move.piece === 'r' && openFileFor(fenAfter, move.to[0])) return 'activates the rook on the open file';
    if (move.piece === 'p') return `advances the pawn to ${move.to}`;
    return `improves the ${pieceName(move.piece)}`;
  } catch {
    return null;
  }
}

/** An immediate checkmate available to the side to move, as SAN. */
function findMateInOne(after: Chess, color: Color): string | null {
  if (after.turn() !== color) return null;
  for (const move of after.moves({ verbose: true })) {
    if (move.san.endsWith('#')) return move.san;
  }
  return null;
}

/** The biggest capture the side to move can win in the position after the move. */
function bestOpponentCapture(
  after: Chess,
  color: Color,
): { piece: PieceSymbol; square: Square; gain: number } | null {
  if (after.turn() !== color) return null;
  let best: { piece: PieceSymbol; square: Square; gain: number } | null = null;
  for (const move of after.moves({ verbose: true })) {
    if (!move.captured) continue;
    let gain = PIECE_VALUES[move.captured];
    try {
      const next = new Chess(after.fen());
      next.move({ from: move.from, to: move.to, promotion: move.promotion });
      gain -= seeGain(next.fen(), move.to as Square);
    } catch {
      continue;
    }
    if (gain >= 1.5 && (!best || gain > best.gain)) {
      best = { piece: move.captured, square: move.to as Square, gain };
    }
  }
  return best;
}

/** Short reason a bad move fails, with the better move when it is known. */
function describeBadMove(args: {
  fenBefore: string;
  after: Chess;
  mover: Color;
  cls: MoveClass;
  cpl: number;
  evalBefore: number;
  evalAfter: number;
  bestSan: string | null;
  bestUci: string;
}): string {
  const { fenBefore, after, mover, cls, cpl, evalBefore, evalAfter, bestSan, bestUci } = args;
  const opponent = otherSide(mover);
  const label =
    cls === 'inaccuracy' ? 'This is a slight inaccuracy.' : cls === 'mistake' ? 'This is a mistake.' : 'This is a blunder.';
  const parts = [label];
  const mate = cls === 'inaccuracy' ? null : findMateInOne(after, opponent);

  if (cls !== 'inaccuracy') {
    const hang = mate ? null : bestOpponentCapture(after, opponent);
    if (mate) parts.push(`It allows ${mate} for ${sideName(opponent)}.`);
    else if (hang) parts.push(`It lets ${sideName(opponent)} win the ${pieceName(hang.piece)} on ${hang.square}.`);
  }
  if (evalBefore >= 100 && evalAfter < 100) parts.push('It gives away the advantage.');
  if (!mate) parts.push(`It costs about ${pawnsLost(cpl)} pawns.`);

  if (bestSan) {
    const idea = bestUci ? bestMoveIdea(fenBefore, bestUci) : null;
    parts.push(`The better move was ${bestSan}.${idea ? ` It ${idea}.` : ''}`);
  }
  return parts.join(' ');
}

/** Short verdict that matches the move class. */
function classVerdict(cls: MoveClass, evalAfter: number, mover: Color): string {
  const checkmate = evalAfter >= 9000;
  switch (cls) {
    case 'brilliant':
      return `This is a sound sacrifice. ${advantageText(evalAfter, mover)}`;
    case 'best':
      return checkmate
        ? 'The engine rates this as the best move.'
        : `The engine rates this as the best move. ${advantageText(evalAfter, mover)}`;
    case 'excellent':
      return checkmate ? 'It is one of the best moves.' : `It is one of the best moves. ${advantageText(evalAfter, mover)}`;
    case 'good':
      return checkmate ? 'It is a solid move.' : `It is a solid move. ${advantageText(evalAfter, mover)}`;
    default:
      return advantageText(evalAfter, mover);
  }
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
  const phase = phaseFor(fenAfter, ply);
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
 * This is the same tag used by the move explanation, without a Reckless
 * search, so analysis panels can show it immediately.
 */
export function principleForMove(fenBefore: string, uci: string, ply: number): ChessPrinciple | null {
  try {
    const before = new Chess(fenBefore);
    const move = before.move(uciToMove(uci));
    const after = new Chess(before.fen());
    const fenAfter = after.fen();
    const materialGain = moveMaterialGain(move, fenAfter);
    // Without an engine check, a piece left en prise is not proof of a sound sacrifice.
    return classifyPrinciple({ after, move, fenAfter, ply, materialGain, sacrifice: false, cpl: 0 });
  } catch {
    return null;
  }
}

export interface BrilliantExplanation {
  /** e.g. "11. Qxh7+!!". */
  moveLabel: string;
  mover: Color;
  /** What the move does on the board. */
  surface: string;
  /** Why the engine graded this move brilliant. */
  why: string;
  /** Short Reckless verdict sentence when the analysis values are known. */
  engine: string;
  /** Material offered on the destination square, in pawns. */
  seeSacrifice: number;
  /** Net material given up after the move's own capture, in pawns. */
  netSacrifice: number;
  /** Chess principle that the move follows. */
  principle: ChessPrinciple;
}

export interface TacticalSequenceStep {
  /** 1-based ply in the game. */
  ply: number;
  san: string;
  uci: string;
  color: Color;
  from: string;
  to: string;
  /** e.g. "11. Qxh7+" or "11... Kxh7". */
  label: string;
  fenBefore: string;
  fenAfter: string;
}

/**
 * Build the concrete move sequence that starts with the brilliant move and
 * follows the engine's continuation. Illegal continuation moves stop the line.
 */
export function buildTacticalSequence(input: {
  fenBefore: string;
  uci: string;
  ply: number;
  continuation?: string[];
}): TacticalSequenceStep[] | null {
  try {
    const board = new Chess(input.fenBefore);
    const steps: TacticalSequenceStep[] = [];
    const moves = [input.uci, ...(input.continuation ?? [])];
    for (let i = 0; i < moves.length; i++) {
      const uci = moves[i];
      if (!uci || uci.length < 4) break;
      const fenBefore = board.fen();
      let move: Move;
      try {
        move = board.move(uciToMove(uci));
      } catch {
        if (i === 0) return null;
        break;
      }
      const ply = input.ply + i;
      steps.push({
        ply,
        san: move.san,
        uci,
        color: move.color,
        from: move.from,
        to: move.to,
        label: moveLabel(ply, move.san),
        fenBefore,
        fenAfter: board.fen(),
      });
      if (board.isGameOver()) break;
    }
    return steps.length ? steps : null;
  } catch {
    return null;
  }
}

/**
 * Build a short, plain explanation for a move that already has an engine
 * verdict of "brilliant". It uses the stored analysis values and the same
 * board wording as the move explanation panel.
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
    const before = new Chess(input.fenBefore);
    const beforeFen = before.fen();
    const mover = before.turn();
    const move = before.move(uciToMove(input.uci));
    const after = new Chess(before.fen());
    const fenAfter = after.fen();
    const surface = describeSurface(new Chess(beforeFen), move, fenAfter, input.ply);
    const seeSacrifice = Math.round(seeGain(fenAfter, move.to as Square) * 10) / 10;
    const capturedValue = move.captured ? PIECE_VALUES[move.captured] : 0;
    // Net material the mover gives up: the opponent's best gain on the
    // destination square minus the material the move itself captured.
    const netSacrifice = Math.round(Math.max(0, seeSacrifice - capturedValue) * 10) / 10;
    const materialGain = moveMaterialGain(move, fenAfter);
    const principle = classifyPrinciple({
      after,
      move,
      fenAfter,
      ply: input.ply,
      materialGain,
      sacrifice: seeSacrifice >= 1,
      cpl: input.cpl ?? 0,
    });
    const opponent = otherSide(mover);
    const piece = pieceName(move.promotion ?? move.piece);
    const targetText = joinTargets(attackTargets(after, move.to as Square, mover));
    const isMate = move.san.includes('#');
    const isCheck = !isMate && move.san.includes('+');
    const sacText =
      netSacrifice >= 0.5
        ? `It gives up about ${pawnsText(netSacrifice)} of material: the ${piece} on ${move.to} is offered as a sacrifice${move.captured ? ` after capturing the ${pieceName(move.captured)}` : ''}.`
        : move.captured
          ? `It offers the ${piece} on ${move.to} as a sacrifice after capturing the ${pieceName(move.captured)}.`
          : 'It puts material at risk on purpose.';
    const pressure = isMate
      ? `It is checkmate, so the sacrifice ends the game at once.`
      : isCheck
        ? `It gives check, so ${sideName(opponent)} must answer at once and has no time to take the material.`
        : targetText
          ? `The ${piece} on ${move.to} attacks ${targetText}, so the sacrifice keeps the initiative.`
          : `The sacrifice gains time and opens lines for the remaining pieces.`;
    const hasAfter = typeof input.evalAfter === 'number' && Number.isFinite(input.evalAfter);
    const hasEngine =
      typeof input.evalBefore === 'number' &&
      Number.isFinite(input.evalBefore) &&
      hasAfter &&
      typeof input.depth === 'number' &&
      input.depth > 0;
    const evalAfter = typeof input.evalAfter === 'number' && Number.isFinite(input.evalAfter) ? input.evalAfter : null;
    const soundness =
      evalAfter === null
        ? 'A sacrifice is sound only when the attack or the resulting position is worth more than the material.'
        : evalAfter >= 100
          ? `The sacrifice is sound: after the move, ${advantageText(evalAfter, mover)} The attack and active pieces are worth more than the material.`
          : `The sacrifice offers compensation, but the engine does not rate ${sideName(mover)} as better after the move: ${advantageText(evalAfter, mover)}`;
    const why = `${sacText} ${pressure} ${soundness}`;
    const engine = hasAfter && hasEngine
      ? `Reckless (depth ${input.depth}) agrees: ${advantageText(input.evalAfter as number, mover)}`
      : '';
    return { moveLabel: `${moveLabel(input.ply, move.san)}!!`, mover, surface, why, engine, seeSacrifice, netSacrifice, principle };
  } catch {
    return null;
  }
}

/**
 * Explain one move with two simple layers: what happened on the board and
 * why it is good or bad. The wording comes from board features and the engine
 * evaluation, so it never invents a line.
 */
export async function explainMove(input: {
  fenBefore: string;
  san: string;
  uci: string;
  ply: number;
  openingName?: string | null;
  /** Set to 'bot' for moves from the bot. It adds the teaching voice. */
  mover?: 'player' | 'bot';
  /** Bot name used in the bot explanation, e.g. "Mikhail Tal". */
  moverName?: string;
  /** Legend id used to pick the player's teaching voice, e.g. "tal" or "coach-fen". */
  voiceId?: string | null;
  evaluate: PositionEvaluator;
  depth?: number;
}): Promise<MoveExplanation> {
  const depth = input.depth ?? 9;
  const boardBefore = new Chess(input.fenBefore);
  const beforeFen = boardBefore.fen();
  const mover = boardBefore.turn();
  const move = boardBefore.move(uciToMove(input.uci));
  const fenAfter = boardBefore.fen();
  const boardAfter = new Chess(fenAfter);

  const beforeEval = await input.evaluate(beforeFen, depth);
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
      bestSan = new Chess(beforeFen).move(uciToMove(bestUci)).san;
    } catch {
      bestSan = null;
    }
  }

  const materialGain = moveMaterialGain(move, fenAfter);
  const principle = classifyPrinciple({
    after: boardAfter,
    move,
    fenAfter,
    ply: input.ply,
    materialGain,
    sacrifice,
    cpl,
  });
  const concrete = describeSurface(new Chess(beforeFen), move, fenAfter, input.ply);
  const targets = attackTargets(boardAfter, move.to as Square, mover);
  const forcing =
    cls === 'brilliant' ||
    sacrifice ||
    move.san.includes('#') ||
    move.san.includes('+') ||
    targets.length > 0;
  const voice = input.mover === 'bot' ? getLegendVoice(input.voiceId) : undefined;
  const rough = cls === 'inaccuracy' || cls === 'mistake' || cls === 'blunder';

  const surface = voice && !rough ? `${voice.cue} ${concrete}` : concrete;
  let deeper: string;
  if (rough) {
    deeper = describeBadMove({
      fenBefore: beforeFen,
      after: boardAfter,
      mover,
      cls,
      cpl,
      evalBefore,
      evalAfter,
      bestSan,
      bestUci,
    });
  } else {
    const purpose = movePurpose({ after: boardAfter, move, fenAfter, ply: input.ply, materialGain, sacrifice });
    const idea = `${purpose.join(' ')} ${classVerdict(cls, evalAfter, mover)}`;
    if (voice) {
      const greeting = input.ply <= 2 ? `${voice.greeting} ` : '';
      const line = forcing ? voice.attack : voice.quiet;
      deeper = `${greeting}${line} ${idea}`;
    } else {
      deeper = idea;
    }
  }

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
    bestUci,
    isBest,
    sacrifice,
  };
}
