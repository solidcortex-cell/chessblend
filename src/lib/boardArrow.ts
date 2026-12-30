export interface GridPoint {
  file: number;
  rank: number;
}

export interface ArrowPoint {
  x: number;
  y: number;
}

export interface ArrowGeometry {
  /** Polyline from the start square to the arrowhead base. */
  linePoints: ArrowPoint[];
  tip: ArrowPoint;
  headLeft: ArrowPoint;
  headRight: ArrowPoint;
}

const START_GAP = 0.22;
const TIP_GAP = 0.2;
const HEAD_LENGTH = 0.36;
const HEAD_HALF_WIDTH = 0.19;

function direction(dx: number, dy: number): ArrowPoint {
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

/**
 * Build an arrow from square centers in board-grid units.
 * Knight moves bend at a right angle on the long leg (two squares), then turn
 * for the short leg (one square), so the arrow is visibly L-shaped.
 */
export function buildArrowGeometry(from: GridPoint, to: GridPoint): ArrowGeometry {
  const startCenter = { x: from.file + 0.5, y: from.rank + 0.5 };
  const endCenter = { x: to.file + 0.5, y: to.rank + 0.5 };
  const df = to.file - from.file;
  const dr = to.rank - from.rank;
  const isKnight = (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
  const bend = isKnight
    ? Math.abs(dr) > Math.abs(df)
      ? { x: startCenter.x, y: endCenter.y }
      : { x: endCenter.x, y: startCenter.y }
    : null;

  const first = direction((bend ?? endCenter).x - startCenter.x, (bend ?? endCenter).y - startCenter.y);
  const start = {
    x: startCenter.x + first.x * START_GAP,
    y: startCenter.y + first.y * START_GAP,
  };

  const finalFrom = bend ?? startCenter;
  const last = direction(endCenter.x - finalFrom.x, endCenter.y - finalFrom.y);
  const tip = { x: endCenter.x - last.x * TIP_GAP, y: endCenter.y - last.y * TIP_GAP };
  const base = { x: tip.x - last.x * HEAD_LENGTH, y: tip.y - last.y * HEAD_LENGTH };
  const side = { x: -last.y * HEAD_HALF_WIDTH, y: last.x * HEAD_HALF_WIDTH };

  return {
    linePoints: bend ? [start, bend, base] : [start, base],
    tip,
    headLeft: { x: base.x + side.x, y: base.y + side.y },
    headRight: { x: base.x - side.x, y: base.y - side.y },
  };
}
