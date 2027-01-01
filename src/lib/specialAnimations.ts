import { Chess, type Move } from 'chess.js';
import type { Color } from '../types';
import { uciToMove } from './chess';
import type { ReviewMarkerClass } from './moveQuality';

/** The two special board moments: a brilliant move and a blunder. */
export type SpecialAnimationKind = 'brilliant' | 'blunder';

export interface SpecialAnimation {
  /** Unique id so a new animation restarts the CSS keyframes. */
  id: number;
  kind: SpecialAnimationKind;
  from: string;
  to: string;
  /** Colour of the side that made the move. */
  color: Color;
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
    label: 'Brilliant!!',
    hint: 'Glove, glowing square and burning board',
    trigger: { kind: 'brilliant', from: 'e2', to: 'e4', color: 'w' },
  },
  {
    kind: 'blunder',
    label: 'Blunder!!',
    hint: 'Red shock, cracked board and glove',
    trigger: { kind: 'blunder', from: 'd1', to: 'd5', color: 'w' },
  },
];

/**
 * Pick the special animation for a graded move, or null for an ordinary move.
 * A brilliant move shows the gold brilliant FX. A blunder shows the red FX.
 */
export function pickSpecialAnimation(input: {
  cls: ReviewMarkerClass;
  fenBefore: string;
  uci: string;
}): SpecialAnimationTrigger | null {
  if (input.cls !== 'brilliant' && input.cls !== 'blunder') return null;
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
  return { kind: input.cls, from: move.from, to: move.to, color: move.color };
}
