import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color, MoveClass } from '../types';
import { PIECE_NAMES, clamp, formatEval, seeGain, uciToMove } from './chess';
import { openingPlansFor } from './analysisBoard';
import { isGambitName, isTrapName } from './openings';
import { getLegendVoice } from './legendVoice';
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

/** Pick the opening plan line that best fits the piece or idea just played. */
function selectOpeningPlan(openingName: string | null | undefined, move: Move, ply: number): string | null {
  if (!openingName || ply > 24) return null;
  const plans = openingPlansFor(openingName);
  if (!plans.length) return null;
  const tests: RegExp[] = [];
  if (move.piece === 'p') tests.push(/pawn|centre|center|break|push|advance|space/i);
  if (move.piece === 'n') tests.push(/knight|N[a-h]|develop/i);
  if (move.piece === 'b') tests.push(/bishop|B[a-h]|develop|fianchetto/i);
  if (move.piece === 'r') tests.push(/rook|file|Re1|Rd1/i);
  if (move.piece === 'q') tests.push(/queen|Q[a-h]/i);
  if (move.flags.includes('k') || move.flags.includes('q')) tests.push(/castle|king|short|long/i);
  if (move.san.includes('+') || move.san.includes('#')) tests.push(/attack|check|mate|king/i);
  if (move.captured) tests.push(/trade|capture|exchange|pressure|attack/i);
  let best = plans[0];
  let bestScore = 0;
  for (const plan of plans) {
    let score = 0;
    for (const test of tests) if (test.test(plan)) score += 1;
    if (score > bestScore) {
      best = plan;
      bestScore = score;
    }
  }
  return best;
}

/** One short coaching key point, in the style of the opening-coach skill. */
function moveKeyPoint(args: {
  after: Chess;
  move: Move;
  sacrifice: boolean;
  materialGain: number;
}): string {
  const { after, move, sacrifice, materialGain } = args;
  const mover = move.color;
  const isMate = move.san.includes('#');
  const isCheck = !isMate && move.san.includes('+');
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  if (isMate) return 'finish the attack with every piece; the king has no safe square.';
  if (sacrifice) return 'give material only when the initiative and the attack are worth more.';
  if (move.promotion) return 'push the passed pawn and promote it without delay.';
  if (isCheck) return 'forcing moves keep the initiative and limit the opponent’s replies.';
  if (isCastle) return 'castle early, then connect the rooks and choose the plan.';
  if (materialGain >= 2) return 'take the material, but check the opponent’s counter-threats first.';
  if (move.piece === 'p' && CENTRE.has(move.to)) return 'contest the centre early and open lines for your pieces.';
  if (move.piece === 'p') return 'every pawn move changes the structure; make sure it supports your plan.';
  if (move.piece === 'n' || move.piece === 'b') {
    const targets = attackTargets(after, move.to as Square, mover);
    return targets.length ? `develop with a threat against ${joinTargets(targets)}.` : 'bring pieces toward the centre before you start an attack.';
  }
  if (move.piece === 'r') return 'put rooks on open or half-open files.';
  if (move.piece === 'q') return 'activate the queen, but keep her safe from tempo attacks.';
  return 'improve the piece and keep the plan simple.';
}

/** Detailed coaching notes for the deeper idea: piece plan and trap checks. */
function describeCoachingDetails(args: {
  after: Chess;
  move: Move;
  fenAfter: string;
  ply: number;
  materialGain: number;
  sacrifice: boolean;
}): string {
  const { after, move, fenAfter, ply, materialGain, sacrifice } = args;
  const mover = move.color;
  const opponent = otherSide(mover);
  const isMate = move.san.includes('#');
  const isCheck = !isMate && move.san.includes('+');
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const phase = ply >= 24 && materialFor(fenAfter, 'w') + materialFor(fenAfter, 'b') <= 30 ? 'endgame' : ply < 20 ? 'opening' : 'middlegame';
  const notes: string[] = [];

  if (isMate) {
    notes.push('Piece plan: every attacking piece covers an escape square or a block, so the mate cannot be stopped.');
  } else if (sacrifice) {
    notes.push('Piece plan: the sacrificed material buys time and open lines for the rest of the attack. Keep giving forcing moves while the opponent is uncoordinated.');
  } else if (move.promotion) {
    notes.push(`Piece plan: the new ${pieceName(move.promotion)} on ${move.to} adds a decisive force. Bring it into the attack or trade it for the opponent’s best defender.`);
  } else if (isCastle) {
    notes.push('Piece plan: the king is sheltered and the rook is ready to join the game. Next connect the rooks and choose a pawn break.');
  } else if (move.piece === 'p' && CENTRE.has(move.to)) {
    notes.push(`Pawn plan: the pawn on ${move.to} takes space in the centre and controls ${joinTargets(pawnControlSquares(move.to as Square, mover)) || 'key squares'}. Support it with pieces and look for a later pawn break.`);
  } else if (move.piece === 'p') {
    notes.push(`Pawn plan: the pawn on ${move.to} changes the structure. Support it with pieces and look for a useful pawn break before you open the position.`);
  } else if ((move.piece === 'n' || move.piece === 'b') && ply < 20) {
    notes.push(`Piece plan: the ${pieceName(move.piece)} on ${move.to} leaves the back rank and takes an active square${NEAR_CENTRE.has(move.to) ? ' near the centre' : ''}. Finish development and castle before starting an attack.`);
  } else if (move.piece === 'r' && openFileFor(fenAfter, move.to[0])) {
    notes.push(`Piece plan: the rook on ${move.to} stands on an open file. Put it on the seventh rank or behind a passed pawn when the chance comes.`);
  } else if (phase === 'endgame' && move.piece === 'k') {
    notes.push('Endgame plan: the king becomes a fighting piece. Move it toward the centre and push passed pawns only when they are supported.');
  } else {
    const targets = attackTargets(after, move.to as Square, mover);
    if (targets.length) {
      notes.push(`Piece plan: the ${pieceName(move.piece)} on ${move.to} attacks ${joinTargets(targets)}. Use the tempo to improve the rest of your pieces.`);
    } else {
      notes.push(`Piece plan: improve the ${pieceName(move.piece)} on ${move.to}, keep it safe and look for a pawn break that gives your pieces more space.`);
    }
  }

  if (!isMate && ['q', 'r', 'b', 'n'].includes(move.piece)) {
    const attackers = after.attackers(move.to as Square, opponent).length;
    const defenders = after.attackers(move.to as Square, mover).length;
    if (attackers > 0 && defenders === 0) {
      notes.push(`Trap watch: the ${pieceName(move.piece)} on ${move.to} is undefended and attacked. Make sure it has a safe square or a counter-threat before the opponent wins it.`);
    } else if (attackers > defenders && defenders > 0) {
      notes.push(`Move-order check: the ${pieceName(move.piece)} on ${move.to} is attacked more times than it is defended, so a trade may favour the opponent.`);
    }
  }
  if (materialGain > 0 && !isMate && !isCheck) {
    notes.push('Trap watch: after winning material, check the opponent’s forcing replies before you continue your own plan.');
  }
  return notes.join(' ');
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

/** Deeper idea for a bot move, in the legend's voice when one is available. */
type BotIdea =
  | 'mate'
  | 'sacrifice'
  | 'promotion'
  | 'check'
  | 'castle'
  | 'material'
  | 'development'
  | 'centrePawn'
  | 'openFile'
  | 'endgame'
  | 'threat'
  | 'centralKnight'
  | 'centralBishop'
  | 'centralQueen'
  | 'pawn'
  | 'improve';

function describeBotTheory(args: {
  after: Chess;
  move: Move;
  fenAfter: string;
  ply: number;
  materialGain: number;
  sacrifice: boolean;
  moverName: string;
  voiceId?: string | null;
  moveClass?: MoveClass;
}): string {
  const { after, move, fenAfter, ply, materialGain, sacrifice, moverName, voiceId, moveClass } = args;
  const mover = move.color;
  const name = moverName || 'The bot';
  const voice = getLegendVoice(voiceId);
  const isMate = move.san.includes('#');
  const isCheck = !isMate && move.san.includes('+');
  const isCastle = move.flags.includes('k') || move.flags.includes('q');
  const phase = ply >= 24 && materialFor(fenAfter, 'w') + materialFor(fenAfter, 'b') <= 30 ? 'endgame' : ply < 20 ? 'opening' : 'middlegame';
  const backRank = mover === 'w' ? '1' : '8';
  const developed = move.from[1] === backRank && (move.piece === 'n' || move.piece === 'b');
  const targets = attackTargets(after, move.to as Square, mover);
  const targetLabel = joinTargets(targets);

  let idea: BotIdea;
  if (isMate) idea = 'mate';
  else if (sacrifice) idea = 'sacrifice';
  else if (move.promotion) idea = 'promotion';
  else if (isCheck) idea = 'check';
  else if (isCastle) idea = 'castle';
  else if (materialGain >= 2) idea = 'material';
  else if (developed && phase === 'opening') idea = 'development';
  else if (move.piece === 'p' && CENTRE.has(move.to)) idea = 'centrePawn';
  else if (move.piece === 'r' && openFileFor(fenAfter, move.to[0])) idea = 'openFile';
  else if (phase === 'endgame' && (move.piece === 'k' || move.piece === 'p')) idea = 'endgame';
  else if (targets.length) idea = 'threat';
  else if (move.piece === 'n' && NEAR_CENTRE.has(move.to)) idea = 'centralKnight';
  else if (move.piece === 'b' && NEAR_CENTRE.has(move.to)) idea = 'centralBishop';
  else if (move.piece === 'q' && NEAR_CENTRE.has(move.to)) idea = 'centralQueen';
  else if (move.piece === 'p') idea = 'pawn';
  else idea = 'improve';

  let theory: string;
  let style: string;
  let firstStyle: string;
  switch (idea) {
    case 'mate':
      theory = 'The mating net is the end point of exact calculation: every escape square and every block is covered, the standard that Bobby Fischer, World Champion 1972–1975, set for attacking play.';
      style = `${name} completes the attack with every piece: the king has no safe square.`;
      firstStyle = 'I complete the attack with every piece: the king has no safe square.';
      break;
    case 'sacrifice':
      theory = 'Mikhail Tal, World Champion 1960–1961, valued the initiative above material, and Tigran Petrosian, World Champion 1963–1969, used the exchange sacrifice as a positional weapon.';
      style = `${name} gives material deliberately to keep the initiative and the attack.`;
      firstStyle = 'I give material deliberately to keep the initiative and the attack.';
      break;
    case 'promotion':
      theory = "Siegbert Tarrasch's rule is that passed pawns must be pushed: a pawn on the seventh rank ties down enemy pieces, and promotion turns it into a decisive force.";
      style = `${name} converts at once and keeps the opponent under pressure.`;
      firstStyle = 'I convert at once and keep the opponent under pressure.';
      break;
    case 'check':
      theory = 'Garry Kasparov, World Champion 1985–2000, gave the initiative priority: a forcing move such as a check limits the opponent to a few replies and keeps the attack on course.';
      style = `${name} keeps the tempo and leaves the opponent little time for counterplay.`;
      firstStyle = 'I keep the tempo and leave the opponent little time for counterplay.';
      break;
    case 'castle':
      theory = 'Wilhelm Steinitz and Siegbert Tarrasch taught that the king should leave the centre before the position opens; castling secures the king and activates the rook.';
      style = `${name} secures the king first, then looks for counterplay.`;
      firstStyle = 'I secure the king first, then look for counterplay.';
      break;
    case 'material':
      theory = 'Wilhelm Steinitz, the first World Champion (1886–1894), built his play on the accumulation of small advantages; taking material without conceding the initiative is the clearest gain.';
      style = `${name} takes the material at once and asks the opponent to prove compensation.`;
      firstStyle = 'I take the material at once and ask the opponent to prove compensation.';
      break;
    case 'development':
      theory = "Paul Morphy's Opera Game (Paris, 1858) is the classic lesson in rapid development: bring the pieces out before the attack begins.";
      style = `${name} develops the ${pieceName(move.piece)} quickly and invites the opponent to punish it.`;
      firstStyle = `I develop the ${pieceName(move.piece)} quickly and invite the opponent to punish it.`;
      break;
    case 'centrePawn':
      theory = "François-André Philidor wrote in L'Analyse des échecs (1749) that \"the pawns are the soul of chess\", and Steinitz made the strong centre the base of positional play.";
      style = `${name} takes the centre at once and invites a fight.`;
      firstStyle = 'I take the centre at once and invite a fight.';
      break;
    case 'openFile':
      theory = "Siegbert Tarrasch's classical rule places rooks on open files and behind passed pawns; a rook on an open file presses on the camp and can invade the seventh rank.";
      style = `${name} puts the rook on the open file and aims at the opponent's camp.`;
      firstStyle = "I put the rook on the open file and aim at the opponent's camp.";
      break;
    case 'endgame':
      theory = "Wilhelm Steinitz taught that the king is a fighting piece in the endgame, and José Raúl Capablanca's Chess Fundamentals (1921) advises active king play and careful pawn advances.";
      style = `${name} gains ground steadily and limits counterplay.`;
      firstStyle = 'I gain ground steadily and limit counterplay.';
      break;
    case 'threat':
      theory = 'Siegbert Tarrasch taught that a threat ties down a defender: the opponent must spend a tempo on defence while the initiative stays with the attacker.';
      style = `${name} attacks ${targetLabel} and forces a reply.`;
      firstStyle = `I attack ${targetLabel} and force a reply.`;
      break;
    case 'centralKnight':
      theory = "Aron Nimzowitsch's My System (1925) emphasises centralisation: a central knight controls more squares and supports both wings.";
      style = `${name} centralises the knight to increase the pressure.`;
      firstStyle = 'I centralise the knight to increase the pressure.';
      break;
    case 'centralBishop':
      theory = "Richard Réti's Die neuen Ideen im Schachspiel (1922) showed how a bishop on a long diagonal controls the centre from a distance.";
      style = `${name} aims the bishop toward the opponent's king.`;
      firstStyle = "I aim the bishop toward the opponent's king.";
      break;
    case 'centralQueen':
      theory = 'Emanuel Lasker, World Champion 1894–1921, looked for active, practical threats; a queen near the centre can switch quickly to either wing.';
      style = `${name} activates the queen and looks for threats on both wings.`;
      firstStyle = 'I activate the queen and look for threats on both wings.';
      break;
    case 'pawn':
      theory = "François-André Philidor wrote in L'Analyse des échecs (1749) that \"the pawns are the soul of chess\": every pawn advance changes the structure for the rest of the game.";
      style = `${name} shapes the pawn structure to support the plan.`;
      firstStyle = 'I shape the pawn structure to support the plan.';
      break;
    default:
      theory = "Aron Nimzowitsch's My System (1925) starts every plan with piece improvement: bring the least active piece to a better square and avoid creating targets.";
      style = `${name} improves the ${pieceName(move.piece)} without giving the opponent a target.`;
      firstStyle = `I improve the ${pieceName(move.piece)} without giving the opponent a target.`;
      break;
  }

  if (voice) {
    const rough = moveClass === 'inaccuracy' || moveClass === 'mistake' || moveClass === 'blunder';
    const greeting = !rough && ply <= 2 ? `${voice.greeting} ` : '';
    const attack = idea === 'mate' || idea === 'sacrifice' || idea === 'check' || idea === 'threat';
    const line = rough ? '' : `${attack ? voice.attack : voice.quiet} `;
    return `${greeting}${line}${firstStyle}`;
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
  /** Legend id used to pick the player's teaching voice, e.g. "tal" or "coach-fen". */
  voiceId?: string | null;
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
  const concrete = describeSurface(new Chess(beforeFen), boardAfter, move, fenAfter);
  const openingPlan = selectOpeningPlan(input.openingName, move, input.ply);
  const keyPoint = moveKeyPoint({ after: boardAfter, move, sacrifice, materialGain });
  const tip = keyPoint.charAt(0).toUpperCase() + keyPoint.slice(1);
  const voice = input.mover === 'bot' ? getLegendVoice(input.voiceId) : undefined;
  const surface = voice
    ? openingPlan
      ? `${input.openingName} plan: ${openingPlan} ${voice.cue} Key point: ${concrete}`
      : `${voice.cue} Key point: ${concrete} ${tip}`
    : openingPlan
      ? `${input.openingName} plan: ${openingPlan} Key point: ${concrete}`
      : `Key point: ${concrete} ${tip}`;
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
          voiceId: input.voiceId,
          moveClass: cls,
        })
      : describeIntent(boardAfter, move, fenAfter, input.ply, materialGain);
  const engine = engineSentence(isBest, cls, cpl, bestSan, evalBefore, evalAfter, mover, depth, sacrifice);
  const openingPlans = input.openingName && input.ply <= 24 ? openingPlansFor(input.openingName).slice(0, 2) : [];
  const openingDetail = openingPlans.length
    ? `Opening plan (${input.openingName}): ${openingPlans.join(' ')} `
    : input.openingName && input.ply <= 24
      ? `This position comes from the ${input.openingName}. `
      : '';
  const gambitNote =
    input.openingName && input.ply <= 24
      ? isGambitName(input.openingName)
        ? 'Gambit check: the pawn or piece is given for fast development and open lines; do not hurry to win it back if the initiative is worth more.'
        : isTrapName(input.openingName)
          ? `Trap watch: ${input.openingName} has sharp tricks; check the forcing replies before you follow the main line.`
          : ''
      : '';
  const details = describeCoachingDetails({ after: boardAfter, move, fenAfter, ply: input.ply, materialGain, sacrifice });
  const studyTip =
    input.openingName && input.ply <= 24
      ? 'Study tip: learn the plan and the key pawn breaks first; memorise the moves only after the ideas make sense.'
      : '';
  const deeper = `${openingDetail}${intent} ${gambitNote ? `${gambitNote} ` : ''}${details} ${studyTip ? `${studyTip} ` : ''}${engine}`;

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
