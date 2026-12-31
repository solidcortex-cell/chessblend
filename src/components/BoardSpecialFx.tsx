import type { CSSProperties } from 'react';
import type { Color } from '../types';
import { boardCoordinates } from '../lib/chess';
import type { SpecialAnimation } from '../lib/specialAnimations';
import { Piece } from './Pieces';

const TITLE: Record<SpecialAnimation['kind'], { title: string; sub: string }> = {
  brilliant: { title: 'BRILLIANT!!', sub: '' },
  'queen-capture': { title: 'QUEEN TAKEN!', sub: 'The queen falls' },
  'fork-great': { title: 'FORK!!', sub: 'Great move' },
};

/** Fixed spark directions so renders stay deterministic. */
const SPARKS = Array.from({ length: 16 }, (_, index) => {
  const angle = (Math.PI * 2 * index) / 16;
  const distance = 15 + (index % 4) * 5;
  return {
    dx: `${(Math.cos(angle) * distance).toFixed(1)}cqw`,
    dy: `${(Math.sin(angle) * distance).toFixed(1)}cqw`,
    delay: `${0.06 + (index % 5) * 0.045}s`,
  };
});

const FINGERS = [
  'M62 78 L30 106',
  'M71 86 L40 122',
  'M82 91 L56 128',
  'M91 87 L77 120',
  'M56 76 L24 65',
];

interface Point {
  x: number;
  y: number;
}

/** Jagged lightning line between two square centres (viewBox 0 0 8 8). */
function boltPoints(from: Point, to: Point): string {
  const x1 = from.x / 12.5;
  const y1 = from.y / 12.5;
  const x2 = to.x / 12.5;
  const y2 = to.y / 12.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy) || 1;
  const normalX = -dy / length;
  const normalY = dx / length;
  const points = [`${x1.toFixed(2)},${y1.toFixed(2)}`];
  for (let step = 1; step <= 4; step++) {
    const t = step / 5;
    const offset = (step % 2 === 0 ? 1 : -1) * 0.16;
    points.push(`${(x1 + dx * t + normalX * offset).toFixed(2)},${(y1 + dy * t + normalY * offset).toFixed(2)}`);
  }
  points.push(`${x2.toFixed(2)},${y2.toFixed(2)}`);
  return points.join(' ');
}

/** White cartoon glove that points at or grabs the key square. */
function PointerHand({ className, style }: { className: string; style: CSSProperties }) {
  return (
    <svg className={className} style={style} viewBox="0 0 150 150" aria-hidden="true">
      <g fill="none" strokeLinecap="round">
        <g stroke="#181818" strokeWidth="24">
          {FINGERS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g stroke="#fafafa" strokeWidth="12">
          {FINGERS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </g>
      <g stroke="#181818" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round">
        <path d="M102 10 L142 27 L127 58 L87 41 Z" fill="#f1f1f1" />
        <path
          d="M92 48 C108 52 112 76 98 88 L74 96 C58 99 50 86 60 76 L76 62 C82 54 86 48 92 48 Z"
          fill="#fafafa"
        />
      </g>
    </svg>
  );
}

export function BoardSpecialFx({
  animation,
  orientation,
}: {
  animation: SpecialAnimation;
  orientation: Color;
}) {
  const { kind } = animation;
  const copy = TITLE[kind];
  const at = (square: string): Point => {
    const pos = boardCoordinates(square, orientation);
    return { x: (pos.file + 0.5) * 12.5, y: (pos.rank + 0.5) * 12.5 };
  };
  const from = at(animation.from);
  const to = at(animation.to);
  const targets = animation.targets.map((square) => ({ square, ...at(square) }));
  const enemyColor: Color = animation.color === 'w' ? 'b' : 'w';
  // On a capture the moved piece sits on the target square, so the captured
  // queen is shown at the same spot.
  const queenAt = kind === 'queen-capture' ? to : null;

  return (
    <div key={animation.id} className={`board-special is-${kind}`} aria-hidden="true">
      <span className="special-vignette" />
      {kind === 'brilliant' && <span className="special-warmth" />}
      <span className="special-flash" />
      {kind === 'brilliant' && (
        <span className="special-bloom" style={{ left: `${to.x}%`, top: `${to.y}%` }} />
      )}
      <span className="special-spotlight" style={{ left: `${from.x}%`, top: `${from.y}%` }} />
      <span className="special-spotlight is-target" style={{ left: `${to.x}%`, top: `${to.y}%` }} />
      {targets.map((target, index) => (
        <span
          key={target.square}
          className="special-spotlight is-fork"
          style={{ left: `${target.x}%`, top: `${target.y}%`, animationDelay: `${0.18 + index * 0.1}s` }}
        />
      ))}

      {kind === 'brilliant' && (
        <span className="special-rays" style={{ left: `${to.x}%`, top: `${to.y}%` }} />
      )}

      <svg className="special-lines" viewBox="0 0 8 8" preserveAspectRatio="none">
        {kind === 'fork-great' ? (
          targets.map((target, index) => (
            <polyline
              key={target.square}
              className="special-bolt"
              points={boltPoints(to, target)}
              style={{ animationDelay: `${0.16 + index * 0.09}s` }}
            />
          ))
        ) : (
          <line
            className="special-line"
            x1={from.x / 12.5}
            y1={from.y / 12.5}
            x2={to.x / 12.5}
            y2={to.y / 12.5}
          />
        )}
      </svg>

      <span className="special-rings" style={{ left: `${to.x}%`, top: `${to.y}%` }}>
        <i />
        <i />
        <i />
      </span>

      {queenAt && (
        <span className="special-queen" style={{ left: `${queenAt.x}%`, top: `${queenAt.y}%` }}>
          <Piece type="q" color={enemyColor} />
          <i className="special-slash" />
        </span>
      )}

      <span className="special-sparks" style={{ left: `${to.x}%`, top: `${to.y}%` }}>
        {SPARKS.map((spark, index) => (
          <i
            key={index}
            style={
              {
                '--dx': spark.dx,
                '--dy': spark.dy,
                '--delay': spark.delay,
              } as CSSProperties
            }
          />
        ))}
      </span>

      {kind === 'brilliant' && (
        <span className="special-square-glow" style={{ left: `${to.x}%`, top: `${to.y}%` }} />
      )}

      <PointerHand
        className={`special-hand is-${kind}`}
        style={{ left: `${to.x + 4.5}%`, top: `${to.y + 4.5}%` }}
      />

      <span className="special-title-wrap">
        {kind === 'brilliant' ? (
          <>
            <span className="special-eyebrow">CHESS BRILLIANCY</span>
            <strong className="special-title">{copy.title}</strong>
            <span className="special-underline" />
            {Array.from({ length: 6 }, (_, index) => (
              <i key={index} className={`special-star s${index + 1}`} />
            ))}
          </>
        ) : (
          <>
            <strong className="special-title">{copy.title}</strong>
            <span className="special-sub">{copy.sub}</span>
          </>
        )}
      </span>
    </div>
  );
}
