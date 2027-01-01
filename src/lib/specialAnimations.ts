import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color } from '../types';
import { PIECE_VALUES, uciToMove } from './chess';
import type { ReviewMarkerClass } from './moveQuality';

/** The three special 3D board moments. */
export type SpecialAnimationKind = 'brilliant' | 'queen-capture' | 'fork-great';

export interface SpecialAnimation {
  /** Unique id so a new animation restarts the CSS keyframes. */
  id: number;
  kind: SpecialAnimationKind;
  from: string;
  to: string;
  /** Colour of the side that made the move. */
  color: Color;
  /** Squares attacked by the moved piece in the fork, highest value first. */
  targets: string[];
}

export type SpecialAnimationTrigger = Omit<SpecialAnimation, 'id'>;

/** Sample moves for the "Play example" menu. Only the overlay is drawn. */
export const SPECIAL_PREVIEWS: {
  kind: SpecialAnimationKind;
  label: string;
  hint: string;
  trigger: SpecialAnimationTrigger;
}[] = [
  {
    kind: 'brilliant',
    label: 'Brilliant move',
    hint: 'Gold glow, glove and title',
    trigger: { kind: 'brilliant', from: 'e2', to: 'e4', color: 'w', targets: [] },
  },
  {
    kind: 'queen-capture',
    label: 'Queen capture',
    hint: 'Tilted board and falling queen',
    trigger: { kind: 'queen-capture', from: 'd1', to: 'd5', color: 'w', targets: [] },
  },
  {
    kind: 'fork-great',
    label: 'Great fork',
    hint: 'Lightning bolts to two targets',
    trigger: { kind: 'fork-great', from: 'f5', to: 'd6', color: 'w', targets: ['c8', 'e8'] },
  },
];

/**
 * Enemy pieces (not pawns) that the moved piece attacks after the move.
 * A fork needs two or more targets, and their total value must be at least
 * the value of the moved piece.
 */
function forkTargets(chess: Chess, to: Square, color: Color, movedValue: number): string[] {
  const found: { square: string; value: number }[] = [];
  let total = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color === color || cell.type === 'p') continue;
      if (!chess.attackers(cell.square, color).includes(to)) continue;
      const value = PIECE_VALUES[cell.type];
      found.push({ square: cell.square, value });
      total += value;
    }
  }
  if (found.length < 2 || total < movedValue) return [];
  return found.sort((a, b) => b.value - a.value).map((item) => item.square);
}

/**
 * Pick the special animation for a graded move, or null for an ordinary move.
 * Priority: brilliant move, then capturing the enemy queen, then a great move
 * that forks two or more enemy pieces.
 */
export function pickSpecialAnimation(input: {
  cls: ReviewMarkerClass;
  fenBefore: string;
  uci: string;
}): SpecialAnimationTrigger | null {
  let board: Chess;
  try {
    board = new Chess(input.fenBefore);
  } catch {
    return null;
  }
  let move: Move;
  try {
    move = board.move(uciToMove(input.uci));
  } catch {
    return null;
  }
  const base = { from: move.from, to: move.to, color: move.color };
  if (input.cls === 'brilliant') {
    return { ...base, kind: 'brilliant', targets: [] };
  }
  if (move.captured === 'q') {
    return { ...base, kind: 'queen-capture', targets: [] };
  }
  if (input.cls === 'great') {
    const movedValue = PIECE_VALUES[(move.promotion ?? move.piece) as PieceSymbol];
    const targets = forkTargets(board, move.to, move.color, movedValue);
    if (targets.length >= 2) return { ...base, kind: 'fork-great', targets };
  }
  return null;
}
