import type { Color } from '../../types';
import { boardCoordinates } from '../../lib/chess';
import { ARROW } from './colors';
import type { BoardArrow } from './useDrawings';

const HEAD = 0.36;

export function Arrows({ arrows, orientation }: { arrows: BoardArrow[]; orientation: Color }) {
  return (
    <svg className="board-arrows" viewBox="0 0 8 8" aria-hidden="true">
      {arrows.map((arrow, index) => {
        const a = boardCoordinates(arrow.from, orientation);
        const b = boardCoordinates(arrow.to, orientation);
        const dx = b.file - a.file;
        const dy = b.rank - a.rank;
        const length = Math.hypot(dx, dy) || 1;
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const tip = length - 0.15;
        const color = arrow.color ?? ARROW.drawn;
        return (
          <g key={`${arrow.from}${arrow.to}${index}`} opacity="0.85" fill={color} transform={`translate(${a.file + 0.5} ${a.rank + 0.5}) rotate(${angle})`}>
            <path d={`M0.25 -0.08H${tip - HEAD}V-0.22L${tip} 0L${tip - HEAD} 0.22V0.08H0.25z`} />
          </g>
        );
      })}
    </svg>
  );
}
