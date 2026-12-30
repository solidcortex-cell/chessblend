import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { initials, type Person } from '../../components/ui';

interface MixStripProps {
  people: Person[];
  /** Move the seam after `index` by a number of percentage points. */
  onSeam: (index: number, delta: number) => void;
}

/** The mix as one wide portrait. Drag a seam to give one player more of it. */
export function MixStrip({ people, onSeam }: MixStripProps) {
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ index: number; x: number } | null>(null);
  const last = people.length - 1;

  const onPointerDown = (index: number) => (e: PointerEvent) => {
    drag.current = { index, x: e.clientX };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    const width = root.current?.getBoundingClientRect().width ?? 0;
    if (!drag.current || !width) return;
    const points = Math.trunc(((e.clientX - drag.current.x) / width) * 100);
    if (!points) return;
    onSeam(drag.current.index, points);
    drag.current = { ...drag.current, x: drag.current.x + (points / 100) * width };
  };
  const onKeyDown = (index: number) => (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key];
    if (!step) return;
    e.preventDefault();
    onSeam(index, step);
  };
  const stop = () => { drag.current = null; };

  return (
    <div className="strip" dir="ltr" ref={root}>
      {people.map((p, i) => (
        <div key={p.id} className="strip-part" style={{ flexGrow: p.share, '--slice': p.color } as CSSProperties}>
          <div className="strip-pic">{p.image ? <img src={p.image} alt="" draggable={false} /> : <span>{initials(p.name)}</span>}</div>
          <b className="num">{Math.round(p.share * 100)}%</b>
          {i < last && (
            <div
              className="strip-seam"
              role="slider"
              tabIndex={0}
              aria-label={`${p.name} against ${people[i + 1].name}`}
              aria-valuemin={1}
              aria-valuemax={Math.round((p.share + people[i + 1].share) * 100) - 1}
              aria-valuenow={Math.round(p.share * 100)}
              aria-valuetext={`${p.name} ${Math.round(p.share * 100)} percent, ${people[i + 1].name} ${Math.round(people[i + 1].share * 100)} percent`}
              onPointerDown={onPointerDown(i)}
              onPointerMove={onPointerMove}
              onPointerUp={stop}
              onPointerCancel={stop}
              onKeyDown={onKeyDown(i)}
            />
          )}
        </div>
      ))}
    </div>
  );
}
