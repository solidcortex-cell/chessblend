import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { cx } from '../ui';

interface MoveListProps {
  moves: string[];
  /** 1-based number of the half-move on the board; 0 is the start. */
  current: number;
  onSelect: (ply: number) => void;
  mark?: (ply: number) => ReactNode;
  onMenu?: (e: MouseEvent, ply: number) => void;
  /** 1 when the list starts with a Black move. */
  offset?: 0 | 1;
}

/** The score sheet: numbered rows with White on the left. */
export function MoveList({ moves, current, onSelect, mark, onMenu, offset = 0 }: MoveListProps) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = ref.current;
    const active = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !active) return;
    const top = active.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + active.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top - list.clientHeight / 2;
  }, [current, moves.length]);

  const rows = Array.from({ length: Math.ceil((moves.length + offset) / 2) }, (_, row) => [row * 2 - offset, row * 2 + 1 - offset]);
  return (
    <ol className="moves" dir="ltr" translate="no" ref={ref} aria-label="Moves">
      {rows.map((cells, row) => (
        <li key={row}>
          <span className="moves-no">{row + 1}</span>
          {cells.map((index) => {
            if (index < 0) return <span key={index} className="moves-gap">…</span>;
            if (index >= moves.length) return <span key={index} />;
            const ply = index + 1;
            return (
              <button key={index} type="button" className={cx(ply === current && 'is-now')} aria-current={ply === current ? 'true' : undefined} onClick={() => onSelect(ply)} onContextMenu={onMenu && ((e) => onMenu(e, ply))}>
                {moves[index]}{mark?.(ply)}
              </button>
            );
          })}
        </li>
      ))}
    </ol>
  );
}
