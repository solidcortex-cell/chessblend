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
  // chess.moves() lists moves for the side to move only. After a move it is the
  // opponent's turn, so probe a copy with the mover on move to list its attacks.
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

/** Squares a pawn controls from `square` after it moves there. */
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

/** True for the two long diagonals: a1-h8 and h1-a8. */
function onLongDiagonal(square: Square): boolean {
  const fileIndex = square.charCodeAt(0) - 97;
  const rank = Number(square[1]);
  return fileIndex === rank - 1 || fileIndex + rank === 8;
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
    const rank = move.to[1];
    const rookFrom = `${side === 'kingside' ? 'h' : 'a'}${rank}`;
    const rookTo = `${side === 'kingside' ? 'f' : 'd'}${rank}`;
    sentences.push(
      `Castles ${side}: the king moves from ${move.from} to ${move.to} and the rook from ${rookFrom} to ${rookTo}${isCheck ? ', giving check' : ''}.`,
    );
  } else if (move.promotion) {
    sentences.push(
      `Promotes the pawn on ${move.from} to a ${pieceName(move.promotion)} on ${move.to}${victim ? `, capturing the ${sideName(opponent).toLowerCase()} ${pieceName(victim.type)} there` : ''}.`,
    );
  } else if (victim) {
    sentences.push(`Captures the ${sideName(opponent).toLowerCase()} ${pieceName(victim.type)} on ${move.to} with the ${pieceName(move.piece)} from ${move.from}.`);
  } else if (move.piece === 'p') {
    const control = pawnControlSquares(move.to as Square, mover);
    const controlText = control.length ? `, controlling ${joinTargets(control)}` : '';
    if (CENTRE.has(move.to)) sentences.push(`Advances the pawn from ${move.from} to ${move.to}, taking space in the centre${controlText}.`);
    else if (NEAR_CENTRE.has(move.to)) sentences.push(`Advances the pawn from ${move.from} to ${move.to}, supporting the centre${controlText}.`);
    else sentences.push(`Advances the pawn from ${move.from} to ${move.to}${controlText}.`);
  } else if (move.piece === 'n') {
    sentences.push(`Moves the knight from ${move.from} to ${move.to}${NEAR_CENTRE.has(move.to) ? ', closer to the centre' : ''}.`);
  } else if (move.piece === 'b') {
    sentences.push(`Moves the bishop from ${move.from} to ${move.to}${onLongDiagonal(move.to as Square) ? ', taking aim along the long diagonal' : ''}.`);
  } else if (move.piece === 'r') {
    const open = openFileFor(fenAfter, move.to[0]);
    sentences.push(`Moves the rook from ${move.from} to ${move.to}${open ? ' on an open file' : ''}.`);
  } else if (move.piece === 'q') {
    sentences.push(`Moves the queen from ${move.from} to ${move.to}.`);
  } else {
    sentences.push(`Moves the king from ${move.from} to ${move.to}.`);
  }

  if (isMate) sentences.push(`Checkmate: the ${sideName(opponent).toLowerCase()} king has no legal reply.`);
  else if (isCheck) sentences.push(`Gives check to the ${sideName(opponent).toLowerCase()} king.`);

  if (!isMate && !isCastle) {
    const targets = attackTargets(after, move.to as Square, mover);
    if (targets.length) {
      sentences.push(`The ${pieceName(move.piece)} on ${move.to} attacks ${joinTargets(targets)}.`);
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

  if (isCastle) {
    return 'King safety comes first: Wilhelm Steinitz, the first World Champion (1886–1894), and Siegbert Tarrasch taught that the king should leave the centre before the position opens. Castling shelters the king and brings the rook into play.';
  }
  if (move.promotion) {
    return "Siegbert Tarrasch's classical rule is that passed pawns must be pushed. A pawn on the seventh rank ties down enemy pieces, and promotion turns it into a decisive force.";
  }
  if (move.san.includes('#')) {
    return 'A mating net is the end point of exact calculation: every escape square and every block is covered. Bobby Fischer, World Champion 1972–1975, put it plainly: "I don\'t believe in psychology. I believe in good moves."'; 
  }
  if (move.san.includes('+')) {
    return 'Garry Kasparov, World Champion 1985–2000, gave the initiative priority: forcing moves keep the opponent from carrying out his own plan. The check limits the reply to a few moves.';
  }
  if (materialGain >= 2) {
    return `Wilhelm Steinitz, the first World Champion (1886–1894), built his play on the accumulation of small advantages; winning material without giving up the initiative is the clearest gain. The move wins about ${materialGain} points of material.`;
  }
  if (developed && phase === 'opening') {
    return `Paul Morphy's Opera Game (Paris, 1858) is the classic model of rapid development: bring every piece out quickly and castle before the centre opens. The ${pieceName(move.piece)} leaves the back rank and takes an active square.`;
  }
  if (move.piece === 'p' && CENTRE.has(move.to)) {
    return 'François-André Philidor wrote in L\'Analyse des échecs (1749) that "the pawns are the soul of chess". Steinitz gave the idea a positional form: a strong pawn centre gives the pieces space and open lines.';
  }
  if (move.piece === 'r' && openFileFor(fenAfter, move.to[0])) {
    return "Siegbert Tarrasch's rule places rooks on open files and behind passed pawns. From an open file the rook presses on the opponent's camp and can invade the seventh rank.";
  }
  if (phase === 'endgame' && (move.piece === 'k' || move.piece === 'p')) {
    return "Wilhelm Steinitz taught that the king is a fighting piece in the endgame, and José Raúl Capablanca's Chess Fundamentals (1921) advises active king play with careful pawn advances. Endgame technique converts small advantages into a win.";
  }
  const targets = attackTargets(after, move.to as Square, mover);
  if (targets.length) {
    return `Siegbert Tarrasch taught that a threat ties down a defender: the opponent must spend a tempo on defence while the initiative stays with the attacker. The ${pieceName(move.piece)} on ${move.to} forces a reply against ${joinTargets(targets)}.`;
  }
  if (move.piece === 'q' && NEAR_CENTRE.has(move.to)) {
    return 'Emanuel Lasker, World Champion 1894–1921, treated chess as a practical struggle and looked for active moves that give the opponent the hardest problems. A queen near the centre switches quickly between the wings.';
  }
  if (move.piece === 'n' && NEAR_CENTRE.has(move.to)) {
    return "Aron Nimzowitsch's My System (1925) stresses centralisation: a knight near the centre reaches more squares and supports play on both wings.";
  }
  if (move.piece === 'b' && NEAR_CENTRE.has(move.to)) {
    return "Richard Réti's Die neuen Ideen im Schachspiel (1922) described the hypermodern idea: a bishop on a long diagonal controls the centre from a distance and eyes the opponent's king.";
  }
  if (move.piece === 'p') {
    return 'François-André Philidor wrote in L\'Analyse des échecs (1749) that "the pawns are the soul of chess": a pawn move permanently changes the structure, so each advance should support the plan or take space.';
  }
  return `Aron Nimzowitsch's My System (1925) begins every plan with piece improvement: bring the least active piece to a better square without creating a target. The ${pieceName(move.piece)} takes a more useful square.`;
}

/**
 * Deeper idea for a move made by the bot. The wording links the concrete move
 * to historical grandmaster theory (Philidor, Steinitz, Tarrasch, Nimzowitsch,
 * Réti, Capablanca, Lasker, Fischer, Kasparov, Tal, Petrosian) and to the
 * bot's own style. Stockfish supplies the verdict that follows this text.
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
    theory = 'The mating net is the end point of exact calculation: every escape square and every block is covered, the standard that Bobby Fischer, World Champion 1972–1975, set for attacking play.';
    style = `${name} completes the attack with every piece: the king has no safe square.`;
  } else if (sacrifice) {
    theory = 'Mikhail Tal, World Champion 1960–1961, valued the initiative above material, and Tigran Petrosian, World Champion 1963–1969, used the exchange sacrifice as a positional weapon.';
    style = `${name} gives material deliberately to keep the initiative and the attack.`;
  } else if (move.promotion) {
    theory = "Siegbert Tarrasch's rule is that passed pawns must be pushed: a pawn on the seventh rank ties down enemy pieces, and promotion turns it into a decisive force.";
    style = `${name} converts at once and keeps the opponent under pressure.`;
  } else if (isCheck) {
    theory = 'Garry Kasparov, World Champion 1985–2000, gave the initiative priority: a forcing move such as a check limits the opponent to a few replies and keeps the attack on course.';
    style = `${name} keeps the tempo and leaves the opponent little time for counterplay.`;
  } else if (isCastle) {
    theory = 'Wilhelm Steinitz and Siegbert Tarrasch taught that the king should leave the centre before the position opens; castling secures the king and activates the rook.';
    style = `${name} secures the king first, then looks for counterplay.`;
  } else if (materialGain >= 2) {
    theory = 'Wilhelm Steinitz, the first World Champion (1886–1894), built his play on the accumulation of small advantages; taking material without conceding the initiative is the clearest gain.';
    style = `${name} takes the material at once and asks the opponent to prove compensation.`;
  } else if (developed && phase === 'opening') {
    theory = "Paul Morphy's Opera Game (Paris, 1858) is the classic lesson in rapid development: bring the pieces out before the attack begins.";
    style = `${name} develops the ${pieceName(move.piece)} quickly and invites the opponent to punish it.`;
  } else if (move.piece === 'p' && CENTRE.has(move.to)) {
    theory = "François-André Philidor wrote in L'Analyse des échecs (1749) that \"the pawns are the soul of chess\", and Steinitz made the strong centre the base of positional play.";
    style = `${name} takes the centre at once and invites a fight.`;
  } else if (move.piece === 'r' && openFileFor(fenAfter, move.to[0])) {
    theory = "Siegbert Tarrasch's classical rule places rooks on open files and behind passed pawns; a rook on an open file presses on the camp and can invade the seventh rank.";
    style = `${name} puts the rook on the open file and aims at the opponent's camp.`;
  } else if (phase === 'endgame' && (move.piece === 'k' || move.piece === 'p')) {
    theory = "Wilhelm Steinitz taught that the king is a fighting piece in the endgame, and José Raúl Capablanca's Chess Fundamentals (1921) advises active king play and careful pawn advances.";
    style = `${name} gains ground steadily and limits counterplay.`;
  } else if (targets.length) {
    theory = 'Siegbert Tarrasch taught that a threat ties down a defender: the opponent must spend a tempo on defence while the initiative stays with the attacker.';
    style = `${name} attacks ${targetLabel} and forces a reply.`;
  } else if (move.piece === 'n' && NEAR_CENTRE.has(move.to)) {
    theory = "Aron Nimzowitsch's My System (1925) emphasises centralisation: a central knight controls more squares and supports both wings.";
    style = `${name} centralises the knight to increase the pressure.`;
  } else if (move.piece === 'b' && NEAR_CENTRE.has(move.to)) {
    theory = "Richard Réti's Die neuen Ideen im Schachspiel (1922) showed how a bishop on a long diagonal controls the centre from a distance.";
    style = `${name} aims the bishop toward the opponent's king.`;
  } else if (move.piece === 'q' && NEAR_CENTRE.has(move.to)) {
    theory = 'Emanuel Lasker, World Champion 1894–1921, looked for active, practical threats; a queen near the centre can switch quickly to either wing.';
    style = `${name} activates the queen and looks for threats on both wings.`;
  } else if (move.piece === 'p') {
    theory = "François-André Philidor wrote in L'Analyse des échecs (1749) that \"the pawns are the soul of chess\": every pawn advance changes the structure for the rest of the game.";
    style = `${name} shapes the pawn structure to support the plan.`;
  } else {
    theory = "Aron Nimzowitsch's My System (1925) starts every plan with piece improvement: bring the least active piece to a better square and avoid creating targets.";
    style = `${name} improves the ${pieceName(move.piece)} without giving the opponent a target.`;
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
  const evalText = `After the move, Stockfish (depth ${depth}) gives ${formatEval(evalAfter)} for ${sideName(mover)}${evalBefore >= 9000 && evalAfter >= 9000 ? ' (forced mate)' : ''}.`;
  let verdict: string;
  switch (cls) {
    case 'brilliant':
      verdict = 'It is a sound sacrifice: material goes back, but the position stays winning.';
      break;
    case 'best':
      verdict = isBest ? "This is Stockfish's first choice." : "This is the engine's top choice.";
      break;
    case 'excellent':
      verdict = cpl < 5
        ? `Excellent: practically equal to Stockfish's best move${bestSan ? ` (${bestSan})` : ''}; the loss is under 0.1 pawns.`
        : `Excellent: about ${pawns} pawns below Stockfish's best move${bestSan ? ` (${bestSan})` : ''}, with almost no loss.`;
      break;
    case 'good':
      verdict = cpl < 5
        ? `Solid: practically equal to Stockfish's best move${bestSan ? ` (${bestSan})` : ''}; the position remains playable.`
        : `Solid: about ${pawns} pawns below Stockfish's best move${bestSan ? ` (${bestSan})` : ''}; the position remains playable.`;
      break;
    case 'inaccuracy':
      verdict = `Slightly imprecise: Stockfish preferred ${bestSan ?? 'another move'}; the move costs about ${pawns} pawns.`;
      break;
    case 'mistake':
      verdict = `A mistake: Stockfish preferred ${bestSan ?? 'another move'}; the move costs about ${pawns} pawns.`;
      break;
    default:
      verdict = `A blunder: Stockfish preferred ${bestSan ?? 'another move'}; the move costs about ${pawns} pawns.`;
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
