import { useState, type PointerEvent } from 'react';
import { evalBarWhitePercent } from '../../../lib/analysis';
import { formatEval } from '../../../lib/chess';

const WIDTH = 320;
const HEIGHT = 96;

/** Who was ahead through the game. White fills from the bottom. Click to jump to a move. */
export function EvalGraph({ scores, moves, ply, onSelect }: { scores: number[]; moves: string[]; ply: number; onSelect: (ply: number) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const last = Math.max(1, scores.length - 1);
  const x = (i: number) => (i / last) * WIDTH;
  const y = (cp: number) => HEIGHT - (evalBarWhitePercent(cp) / 100) * HEIGHT;
  const line = scores.map((cp, i) => `${x(i).toFixed(1)},${y(cp).toFixed(1)}`).join(' ');
  const at = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last)));
  };
  const shown = hover ?? Math.min(ply, last);
  const label = shown === 0 ? 'Start' : `${Math.ceil(shown / 2)}${shown % 2 ? '.' : '…'} ${moves[shown - 1] ?? ''}`;
  return (
    <figure className="graph" dir="ltr">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label="Who was ahead through the game. The move list has the same moves in order." onPointerMove={(e) => setHover(at(e))} onPointerLeave={() => setHover(null)} onClick={(e) => onSelect(at(e as PointerEvent<SVGSVGElement>))}>
        <polygon points={`0,${HEIGHT} ${line} ${WIDTH},${HEIGHT}`} className="graph-white" />
        <line x1="0" x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} className="graph-mid" />
        <line x1={x(shown)} x2={x(shown)} y1="0" y2={HEIGHT} className="graph-now" />
      </svg>
      <figcaption className="num"><strong>{label}</strong><span>{formatEval(scores[shown] ?? 0)}</span></figcaption>
    </figure>
  );
}
