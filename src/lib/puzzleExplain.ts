import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../types';
import { PIECE_VALUES, formatEval, kingSquare, seeGain, uciToMove } from './chess';
import type { StockfishLine, StockfishResult } from './engine';
import { CHESS_PRINCIPLE_LABEL, principleForMove } from './explain';
import type { TrainerPuzzle } from './puzzleTrainer';
import { buildThreatReport } from './threats';

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const MATERIAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** What the answer panel shows after a puzzle is solved or revealed. */
export interface PuzzleExplanation {
  /** SAN of the key move: the first move of the solution. */
  keyMove: string;
  /** One short sentence that states the point of the move. */
  summary: string;
  /** Concrete reasons why the move works, in plain sentences. */
  points: string[];
  /** The full answer line with move numbers. */
  line: string;
  /** Chess principle label when the move is not a direct tactic. */
  principle: string | null;
}

function sideName(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

function other(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function pawnsText(pawns: number): string {
  const value = Math.round(pawns * 10) / 10;
  return `${Number.isInteger(value) ? value : value.toFixed(1)} pawn${value === 1 ? '' : 's'}`;
}

/** Numbered SAN line that starts from the puzzle position, e.g. "47... Nd3+ 48. Ke3 Nxf2". */
export function formatSanLine(fen: string, san: string[]): string {
  const parts = fen.split(' ');
  const startSide: Color = parts[1] === 'b' ? 'b' : 'w';
  const fullmove = Math.max(1, Math.trunc(Number(parts[5])) || 1);
  const offset = startSide === 'w' ? 0 : 1;
  const out: string[] = [];
  let previous: Color | null = null;
  for (let i = 0; i < san.length; i++) {
    const color: Color = startSide === 'w' ? (i % 2 === 0 ? 'w' : 'b') : (i % 2 === 0 ? 'b' : 'w');
    const moveNo = fullmove + Math.floor((offset + i) / 2);
    if (color === 'w') {
      out.push(`${moveNo}. ${san[i]}`);
    } else if (previous === 'w' && out.length) {
      out[out.length - 1] += ` ${san[i]}`;
    } else {
      out.push(`${moveNo}... ${san[i]}`);
    }
    previous = color;
  }
  return out.join(' ');
}

function otherSideMaterial(fen: string, color: Color): number {
  let total = 0;
  for (const row of new Chess(fen).board()) {
    for (const cell of row) {
      if (!cell || cell.color !== color) continue;
      total += MATERIAL[cell.type] ?? 0;
    }
  }
  return total;
}

function materialDifference(fen: string, color: Color): number {
  return otherSideMaterial(fen, color) - otherSideMaterial(fen, other(color));
}

function attackTargets(
  chess: Chess,
  square: Square,
  mover: Color,
): { type: PieceSymbol; square: Square }[] {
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
  const seen = new Set<string>();
  const targets: { type: PieceSymbol; square: Square }[] = [];
  try {
    for (const candidate of probe.moves({ verbose: true })) {
      if (candidate.from !== square || candidate.color !== mover || !candidate.captured) continue;
      const piece = probe.get(candidate.to as Square);
      if (!piece || piece.color !== other(mover) || piece.type === 'k') continue;
      if (seen.has(candidate.to)) continue;
      seen.add(candidate.to);
      targets.push({ type: piece.type, square: candidate.to as Square });
    }
  } catch {
    /* ignore positions the probe cannot read */
  }
  return targets;
}

/** Material the move wins after the opponent's best recapture, in pawns. */
function materialGain(move: Move, fenAfter: string): number {
  let gain = 0;
  if (move.captured) gain += PIECE_VALUES[move.captured];
  if (move.promotion) gain += PIECE_VALUES[move.promotion] - 1;
  if (move.captured || move.promotion) gain -= Math.max(0, seeGain(fenAfter, move.to as Square));
  return Math.round(gain * 10) / 10;
}

/** Test position: the mated king stands on `square`. True when it would be in check. */
function kingOnSquareIsAttacked(
  fenAfter: string,
  mated: Color,
  from: Square,
  square: Square,
  capturePieceOnSquare: boolean,
  removeAttacker: Square | null,
): boolean {
  try {
    const chess = new Chess(fenAfter);
    chess.remove(from);
    if (capturePieceOnSquare) chess.remove(square);
    chess.put({ type: 'k', color: mated }, square);
    if (removeAttacker && removeAttacker !== square) chess.remove(removeAttacker);
    const parts = chess.fen().split(' ');
    parts[1] = mated;
    parts[2] = '-';
    parts[3] = '-';
    return new Chess(parts.join(' ')).inCheck();
  } catch {
    return false;
  }
}

/** Which attacking piece covers `square`, for checkmate notes. */
function coverForSquare(
  fenAfter: string,
  mated: Color,
  king: Square,
  square: Square,
  mover: Color,
  capturePieceOnSquare: boolean,
): string | null {
  if (!kingOnSquareIsAttacked(fenAfter, mated, king, square, capturePieceOnSquare, null)) return null;
  const moverKing = kingSquare(fenAfter, mover);
  // The enemy king covers every square next to it, so the mated king cannot step there.
  if (moverKing) {
    const df = Math.abs(square.charCodeAt(0) - moverKing.charCodeAt(0));
    const dr = Math.abs(Number(square[1]) - Number(moverKing[1]));
    if (df <= 1 && dr <= 1) return `covered by the king on ${moverKing}`;
  }
  const board = new Chess(fenAfter).board();
  const candidates: { type: PieceSymbol; square: Square }[] = [];
  for (const row of board) {
    for (const cell of row) {
      if (!cell || cell.color !== mover || cell.type === 'k') continue;
      if (capturePieceOnSquare && cell.square === square) continue;
      candidates.push({ type: cell.type, square: cell.square });
    }
  }
  // Removing a candidate must keep both kings on the board: chess.js stops
  // finding attacks when the attacking side has no king.
  for (const piece of candidates) {
    if (!kingOnSquareIsAttacked(fenAfter, mated, king, square, capturePieceOnSquare, piece.square)) {
      return `covered by the ${PIECE_NAME[piece.type]} on ${piece.square}`;
    }
  }
  return 'covered';
}

/** Why the enemy king has no escape square after a checkmate. */
function mateEscapeText(fenAfterMate: string, mated: Color, mover: Color): string | null {
  const board = new Chess(fenAfterMate);
  const king = kingSquare(fenAfterMate, mated);
  if (!king) return null;
  const file = king.charCodeAt(0) - 97;
  const rank = Number(king[1]);
  const facts: string[] = [];
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (!df && !dr) continue;
      const f = file + df;
      const r = rank + dr;
      if (f < 0 || f > 7 || r < 1 || r > 8) continue;
      const square = `${String.fromCharCode(97 + f)}${r}` as Square;
      const occupant = board.get(square);
      if (occupant && occupant.color === mated) {
        facts.push(`${square} is blocked by its own ${PIECE_NAME[occupant.type]}`);
        continue;
      }
      const cover = coverForSquare(
        fenAfterMate,
        mated,
        king,
        square,
        mover,
        Boolean(occupant && occupant.color === mover),
      );
      if (cover) facts.push(`${square} is ${cover}`);
    }
  }
  if (!facts.length) return null;
  const shown = facts.slice(0, 5);
  const list = shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
  return `The ${sideName(mated).toLowerCase()} king on ${king} has no escape: ${list}.`;
}

function targetsText(targets: { type: PieceSymbol; square: Square }[]): string {
  const shown = targets.slice(0, 2).map((target) => `the ${PIECE_NAME[target.type]} on ${target.square}`);
  return shown.length === 1 ? shown[0] : `${shown[0]} and ${shown[1]}`;
}

/**
 * Build a plain explanation of why the puzzle's first solution move is best.
 * It uses only the position, the solution line and the puzzle theme tags, so it
 * works without an engine. Returns null when the line cannot be replayed.
 */
export function explainPuzzle(
  puzzle: Pick<TrainerPuzzle, 'fen' | 'solution' | 'san' | 'themes'>,
): PuzzleExplanation | null {
  if (!puzzle.solution.length || !puzzle.san.length) return null;
  let mover: Color;
  let keyMove: Move;
  let fenAfter: string;
  let after: Chess;
  try {
    const start = new Chess(puzzle.fen);
    mover = start.turn();
    const board = new Chess(puzzle.fen);
    keyMove = board.move(uciToMove(puzzle.solution[0]));
    after = board;
    fenAfter = board.fen();
  } catch {
    return null;
  }
  const opponent = other(mover);
  const keySan = keyMove.san;
  const isMate = keySan.endsWith('#');
  const isCheck = !isMate && keySan.includes('+');
  const isCastle = keyMove.flags.includes('k') || keyMove.flags.includes('q');
  const captured = keyMove.captured ?? null;
  const gain = materialGain(keyMove, fenAfter);
  const recapture = seeGain(fenAfter, keyMove.to as Square);
  const targets = attackTargets(after, keyMove.to as Square, mover);
  const themes = new Set(puzzle.themes ?? []);
  const threats = isMate || isCheck ? [] : buildThreatReport(puzzle.fen, puzzle.solution[0])?.threats ?? [];
  const lineBoard = new Chess(puzzle.fen);
  let lineFinalFen = fenAfter;
  try {
    lineBoard.move(uciToMove(puzzle.solution[0]));
    for (const uci of puzzle.solution.slice(1)) lineBoard.move(uciToMove(uci));
    lineFinalFen = lineBoard.fen();
  } catch {
    /* the first position is enough for the explanation */
  }
  const solverMoves = Math.ceil(puzzle.san.length / 2);
  const lineEndsInMate = puzzle.san[puzzle.san.length - 1]?.endsWith('#') ?? false;
  const sanLine = formatSanLine(puzzle.fen, puzzle.san);
  const plyParts = puzzle.fen.split(' ');
  const fullmove = Math.max(1, Math.trunc(Number(plyParts[5])) || 1);
  const ply = (fullmove - 1) * 2 + (plyParts[1] === 'b' ? 2 : 1);
  const principleKey = principleForMove(puzzle.fen, puzzle.solution[0], ply);
  const principle = principleKey ? CHESS_PRINCIPLE_LABEL[principleKey] : null;
  const sacrifice = !isMate && recapture >= 1.5 && gain < 0.5;
  const swing = lineEndsInMate ? 0 : materialDifference(lineFinalFen, mover) - materialDifference(puzzle.fen, mover);

  const points: string[] = [];

  if (isMate) {
    const escape = mateEscapeText(fenAfter, opponent, mover);
    const capturePart = captured ? ` after taking the ${PIECE_NAME[captured]} on ${keyMove.to}` : '';
    points.push(
      `${keySan} is checkmate${capturePart}.${escape ? ` ${escape}` : ' The enemy king has no legal move.'}`,
    );
  } else {
    if (isCastle) {
      points.push('It castles the king to safety and brings the rook into play.');
    } else if (keyMove.promotion) {
      points.push(
        `${captured ? `It captures the ${PIECE_NAME[captured]} on ${keyMove.to} and ` : ''}promotes the pawn to a ${PIECE_NAME[keyMove.promotion]}.`,
      );
    } else if (captured) {
      points.push(
        `${keyMove.flags.includes('e') ? 'It captures the pawn en passant' : `It captures the ${sideName(opponent).toLowerCase()} ${PIECE_NAME[captured]} on ${keyMove.to}`}.`,
      );
    } else if (isCheck) {
      points.push(`It moves the ${PIECE_NAME[keyMove.piece]} to ${keyMove.to} with check.`);
    } else {
      points.push(`It moves the ${PIECE_NAME[keyMove.piece]} to ${keyMove.to}.`);
    }
    if (isCheck) points.push(`The check forces ${sideName(opponent)} to respond.`);
    if (gain >= 1.5) {
      points.push(`It wins ${pawnsText(gain)} of material after the best recapture.`);
    } else if (gain >= 0.9 && !captured) {
      points.push(`It wins ${pawnsText(gain)} of material.`);
    }
    if (sacrifice) {
      points.push(`It offers the ${PIECE_NAME[keyMove.piece]} on ${keyMove.to} as a sacrifice.`);
    }
  }

  if (targets.length >= 2) {
    const fork = isCheck || themes.has('fork') || targets.some((target) => target.type !== 'p');
    points.push(`It attacks ${targetsText(targets)} at the same time${fork ? ' (a fork)' : ''}.`);
  } else if (targets.length === 1) {
    if (isCheck) points.push(`It also attacks ${targetsText(targets)}: a fork with check.`);
    else if (!captured && !isMate) points.push(`It attacks ${targetsText(targets)}.`);
  }

  if (threats.length && !isMate) {
    const threat = threats[0];
    if (threat.kind === 'mate') points.push(`It threatens ${threat.san}, checkmate.`);
    else if (threat.kind === 'capture' && threat.victim) {
      points.push(`It threatens ${threat.san}, winning the ${PIECE_NAME[threat.victim]}.`);
    }
  }

  if (lineEndsInMate) {
    if (!isMate) {
      points.push(`The forcing line ends in checkmate in ${solverMoves} move${solverMoves === 1 ? '' : 's'}.`);
    }
  } else if (swing >= 1.5) {
    points.push(`The line wins ${pawnsText(swing)} of material for ${sideName(mover)}.`);
  }

  if (!isMate && points.length <= 2 && principle) {
    points.push(`It follows a simple principle: ${principle.toLowerCase()}.`);
  }

  let summary: string;
  if (isMate) summary = `${keySan} is checkmate.`;
  else if (lineEndsInMate) {
    summary = `${keySan} starts a forced checkmate in ${solverMoves} move${solverMoves === 1 ? '' : 's'}.`;
  } else if (gain >= 1.5) summary = `${keySan} wins material.`;
  else if (sacrifice || themes.has('sacrifice')) summary = `${keySan} is a sound sacrifice.`;
  else if (targets.length >= 2 || (isCheck && targets.length >= 1) || (themes.has('fork') && targets.length >= 1)) {
    summary = `${keySan} creates a fork.`;
  }
  else if (isCheck) summary = `${keySan} keeps the attack going with check.`;
  else summary = `${keySan} is the best move in this position.`;

  return {
    keyMove: keySan,
    summary,
    points: points.slice(0, 5),
    line: sanLine,
    principle,
  };
}

function scoreText(line: StockfishLine, mover: Color): string {
  if (typeof line.mate === 'number' && Number.isFinite(line.mate)) {
    if (line.mate > 0) return `a forced mate in ${line.mate}`;
    if (line.mate < 0) return `a forced mate for ${sideName(other(mover)).toLowerCase()} in ${Math.abs(line.mate)}`;
  }
  return `${formatEval(line.cp)} for ${sideName(mover)}`;
}

function nextBestText(line: StockfishLine, mover: Color): string {
  if (typeof line.mate === 'number' && Number.isFinite(line.mate)) {
    if (line.mate > 0) return `also has a forced mate in ${line.mate}`;
    if (line.mate < 0) return `allows a forced mate for ${sideName(other(mover)).toLowerCase()} in ${Math.abs(line.mate)}`;
  }
  return `is rated ${formatEval(line.cp)} for ${sideName(mover)}`;
}

function moveSanAt(fen: string, uci: string): string | null {
  try {
    return new Chess(fen).move(uciToMove(uci)).san;
  } catch {
    return null;
  }
}

/**
 * Turn a Stockfish MultiPV result for the puzzle position into one sentence
 * that checks the best-move claim. Returns null when the engine cannot confirm
 * the solution move.
 */
export function engineVerdictText(
  puzzle: Pick<TrainerPuzzle, 'fen' | 'san' | 'solution'>,
  result: StockfishResult,
  depth: number,
): string | null {
  const keyUci = puzzle.solution[0];
  const keySan = puzzle.san[0];
  if (!keyUci || !keySan || !result.lines.length) return null;
  const mover: Color = puzzle.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const prefix = `Stockfish (depth ${depth})`;
  const top = result.lines[0];
  if (top.pv[0] === keyUci) {
    const second = result.lines[1];
    const nextSan = second?.pv[0] ? moveSanAt(puzzle.fen, second.pv[0]) : null;
    if (second && nextSan) {
      return `${prefix} agrees: ${keySan} is the best move (${scoreText(top, mover)}). The next best move, ${nextSan}, ${nextBestText(second, mover)}.`;
    }
    return `${prefix} agrees: ${keySan} is the best move (${scoreText(top, mover)}).`;
  }
  const rank = result.lines.findIndex((line) => line.pv[0] === keyUci);
  if (rank > 0) {
    return `${prefix} also puts ${keySan} among the top moves (${scoreText(result.lines[rank], mover)}).`;
  }
  return null;
}
