/**
 * Centipawn-loss boundaries for the shared move classifier.
 * 100 centipawns = 1.00 pawn.
 */
export const MOVE_GRADE_THRESHOLDS = {
  /** Inaccuracy: more than 0.50 and up to 1.00 pawn. */
  inaccuracy: 50,
  /** Mistake: more than 1.00 and up to 2.00 pawns. */
  mistake: 100,
  /** Blunder: more than 2.00 pawns. */
  blunder: 200,
} as const;

export type CoreMoveGrade = 'brilliant' | 'great' | 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface MoveGradeDefinition {
  key: CoreMoveGrade;
  label: string;
  symbol: string;
  /** One-sentence definition. */
  definition: string;
  /** Concrete conditions an engine-based classifier checks. */
  conditions: string[];
  /** Where practical difficulty or rating changes the label. */
  note?: string;
}

/** Engine-based definitions shown in the Player Insights move guide. */
export const MOVE_CLASSIFICATION_GUIDE: MoveGradeDefinition[] = [
  {
    key: 'brilliant',
    label: 'Brilliant',
    symbol: '!!',
    definition:
      'A sound sacrifice: the player gives at least 1.50 pawns of material, stays within 0.20 pawns of the best engine move, and still has a winning advantage of at least +1.00.',
    conditions: [
      'The move is within 0.20 pawns of the best engine move.',
      'The move gives the opponent at least 1.50 pawns of material.',
      'The evaluation after the move is at least +1.00 for the mover.',
    ],
    note: 'Rating changes the bar: a sacrifice that earns Brilliant for a lower-rated player can be only Best for a higher-rated player.',
  },
  {
    key: 'great',
    label: 'Great',
    symbol: '!',
    definition:
      'The only move that wins, keeps equality, or avoids a loss. It can be a critical defence, a unique tactical strike, or the only move that keeps a drawn position drawn.',
    conditions: [
      'It is the engine’s first choice.',
      'No other move is equally good.',
      'It changes the result or saves the game against best play.',
    ],
    note: 'If several moves are equally good, the move is Best, not Great.',
  },
  {
    key: 'best',
    label: 'Best',
    symbol: '★',
    definition: 'The engine’s first choice for the position.',
    conditions: [
      'The move matches the engine’s first choice.',
      'Straightforward moves can be Best when the engine ranks them first.',
    ],
    note: 'A non-best move that loses up to 0.50 pawns is Good; Game Review shows the closest ones as Excellent.',
  },
  {
    key: 'good',
    label: 'Good',
    symbol: '✓',
    definition: 'A solid move that loses 0.50 pawns or less compared with the best engine move and is not the top choice.',
    conditions: [
      'The move is not the engine’s first choice.',
      'It loses 0.50 pawns or less compared with the best engine move.',
    ],
  },
  {
    key: 'inaccuracy',
    label: 'Inaccuracy',
    symbol: '?!',
    definition: 'A move that loses more than 0.50 and up to 1.00 pawns compared with the best engine move.',
    conditions: [
      'The move loses more than 0.50 pawns and up to 1.00 pawn.',
      'Example: a positional concession or a missed improvement.',
    ],
  },
  {
    key: 'mistake',
    label: 'Mistake',
    symbol: '?',
    definition: 'A move that loses more than 1.00 and up to 2.00 pawns compared with the best engine move.',
    conditions: [
      'The move loses more than 1.00 pawn and up to 2.00 pawns.',
      'Example: a tactical oversight or a serious strategic error.',
    ],
  },
  {
    key: 'blunder',
    label: 'Blunder',
    symbol: '??',
    definition:
      'A move that loses more than 2.00 pawns compared with the best engine move, for example turning a win into a draw or loss, or a draw into a loss.',
    conditions: [
      'The move loses more than 2.00 pawns.',
      'Example: hanging a piece or missing a mate threat.',
    ],
  },
];
