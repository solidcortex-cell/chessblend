export interface ResultPillPlacement {
  /** Left anchor as a percentage of the board width. */
  left: number;
  /** Top anchor as a percentage of the board height. */
  top: number;
  /** Anchor side used to keep the pill inside the board on edge files. */
  align: 'left' | 'right';
}

/**
 * Placement for the Checkmate and Winner pills on a board square.
 * `file` and `rank` are visual board coordinates (0..7) after orientation.
 */
export function resultPillPlacement(file: number, rank: number): ResultPillPlacement {
  const safeFile = Math.max(0, Math.min(7, file));
  const safeRank = Math.max(0, Math.min(7, rank));
  const align: 'left' | 'right' = safeFile >= 4 ? 'right' : 'left';
  const left = align === 'right' ? (safeFile + 1) * 12.5 - 1.5 : (safeFile + 0.35) * 12.5;
  return { left, top: (safeRank + 0.24) * 12.5, align };
}
