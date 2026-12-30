import type { Color } from '../../types';
import { buildArrowGeometry, type ArrowPoint } from '../../lib/boardArrow';
import { boardCoordinates } from '../../lib/chess';
import { ARROW } from './colors';
import type { BoardArrow } from './useDrawings';

const points = (list: ArrowPoint[]) => list.map((p) => `${p.x},${p.y}`).join(' ');

/** Straight arrows, with an L shape for knight moves. */
export function Arrows({ arrows, orientation }: { arrows: BoardArrow[]; orientation: Color }) {
  return (
    <svg className="board-arrows" viewBox="0 0 8 8" aria-hidden="true">
      {arrows.map((arrow, index) => {
        const { linePoints, tip, headLeft, headRight } = buildArrowGeometry(boardCoordinates(arrow.from, orientation), boardCoordinates(arrow.to, orientation));
        const color = arrow.color ?? ARROW.drawn;
        return (
          <g key={`${arrow.from}${arrow.to}${index}`} opacity="0.85">
            <polyline points={points(linePoints)} fill="none" stroke={color} strokeWidth="0.16" strokeLinejoin="round" />
            <polygon points={points([tip, headLeft, headRight])} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}
