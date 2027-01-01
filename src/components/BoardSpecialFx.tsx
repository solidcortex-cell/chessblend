import type { CSSProperties } from 'react';
import type { Color } from '../types';
import { boardCoordinates } from '../lib/chess';
import type { SpecialAnimation } from '../lib/specialAnimations';

const TITLE: Record<SpecialAnimation['kind'], string> = {
  brilliant: 'BRILLIANT!!',
  blunder: 'BLUNDER!!',
};

/** Fixed ember directions so renders stay deterministic. */
const EMBERS = Array.from({ length: 26 }, (_, index) => {
  const angle = index * 2.39996;
  const spread = 5 + (index % 6) * 5;
  return {
    dx: `${(Math.cos(angle) * spread).toFixed(1)}cqw`,
    rise: `${(18 + (index % 5) * 8).toFixed(1)}cqw`,
    size: `${(0.7 + (index % 4) * 0.35).toFixed(2)}cqw`,
    delay: `${(0.85 + (index % 5) * 0.08).toFixed(2)}s`,
    duration: `${(1.1 + (index % 4) * 0.15).toFixed(2)}s`,
  };
});

const FINGERS = [
  'M62 78 L30 106',
  'M71 86 L40 122',
  'M82 91 L56 128',
  'M91 87 L77 120',
  'M56 76 L24 65',
];

/** Jagged crack lines that spread from the blunder square (viewBox 0 0 8 8). */
function crackLines(cx: number, cy: number): string[] {
  return Array.from({ length: 9 }, (_, index) => {
    const angle = (index * Math.PI * 2) / 9 + 0.22;
    const length = 2.5 + (index % 3) * 0.75;
    const points = [`${cx.toFixed(2)},${cy.toFixed(2)}`];
    for (let step = 1; step <= 4; step++) {
      const t = step / 4;
      const bend = (step % 2 === 0 ? 1 : -1) * 0.24 * t;
      const x = cx + Math.cos(angle) * length * t + Math.cos(angle + Math.PI / 2) * bend;
      const y = cy + Math.sin(angle) * length * t + Math.sin(angle + Math.PI / 2) * bend;
      points.push(`${Math.max(0.1, Math.min(7.9, x)).toFixed(2)},${Math.max(0.1, Math.min(7.9, y)).toFixed(2)}`);
    }
    return points.join(' ');
  });
}

/** White cartoon glove with a grey outline and cuff. */
function WhiteGlove({ className, style }: { className: string; style: CSSProperties }) {
  return (
    <svg className={className} style={style} viewBox="0 0 150 150" aria-hidden="true">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g stroke="#565c65" strokeWidth="26">
          {FINGERS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g stroke="#f8f9fb" strokeWidth="14">
          {FINGERS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g stroke="#565c65" strokeWidth="7">
          <path d="M103 10 L144 27 L129 60 L87 43 Z" fill="#e7e9ed" />
          <path d="M91 48 C108 52 112 76 98 88 L74 96 C58 99 50 86 60 76 L76 62 C82 54 86 48 91 48 Z" fill="#f8f9fb" />
        </g>
        <path d="M108 19 L138 32 L129 53 L98 40 Z" fill="#d6dae0" opacity="0.8" />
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
  const at = (square: string) => {
    const pos = boardCoordinates(square, orientation);
    return { x: (pos.file + 0.5) * 12.5, y: (pos.rank + 0.5) * 12.5 };
  };
  const from = at(animation.from);
  const to = at(animation.to);
  const cx = to.x / 12.5;
  const cy = to.y / 12.5;
  const fx = from.x / 12.5;
  const fy = from.y / 12.5;

  // Arrow head for the fast move trail.
  const dirX = cx - fx;
  const dirY = cy - fy;
  const length = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / length;
  const uy = dirY / length;
  const head = 0.72;
  const baseX = cx - ux * head;
  const baseY = cy - uy * head;
  const wing = 0.42;
  const arrowHead = [
    `${cx.toFixed(2)},${cy.toFixed(2)}`,
    `${(baseX - uy * wing).toFixed(2)},${(baseY + ux * wing).toFixed(2)}`,
    `${(baseX + uy * wing).toFixed(2)},${(baseY - ux * wing).toFixed(2)}`,
  ].join(' ');

  return (
    <div
      key={animation.id}
      className={`board-special is-${kind}`}
      style={{ '--fx-x': `${to.x}%`, '--fx-y': `${to.y}%` } as CSSProperties}
      aria-hidden="true"
    >
      <span className="fx-shade" />
      <span className="fx-heat" />
      <span className="fx-tiles" />

      {kind === 'blunder' && (
        <svg className="fx-cracks" viewBox="0 0 8 8" preserveAspectRatio="none">
          {crackLines(cx, cy).map((points, index) => (
            <polyline key={index} points={points} style={{ animationDelay: `${index * 0.03}s` }} />
          ))}
        </svg>
      )}

      <svg className="fx-trail" viewBox="0 0 8 8" preserveAspectRatio="none">
        <line x1={fx.toFixed(2)} y1={fy.toFixed(2)} x2={cx.toFixed(2)} y2={cy.toFixed(2)} />
        <polygon points={arrowHead} />
      </svg>

      <span className="fx-square" style={{ left: `${to.x}%`, top: `${to.y}%` }} />

      <span className="fx-halo" style={{ left: `${to.x}%`, top: `${to.y}%` }}>
        {kind === 'brilliant' ? (
          <i className="fx-star" />
        ) : (
          <i className="fx-x">
            <b />
            <b />
          </i>
        )}
        <span className="fx-ring r1" />
        <span className="fx-ring r2" />
        <span className="fx-ring r3" />
      </span>

      {kind === 'blunder' && (
        <span className="fx-impact" style={{ left: `${to.x}%`, top: `${to.y}%` }}>
          <i />
          <i />
          <i />
        </span>
      )}

      <span className="fx-embers" style={{ left: `${to.x}%`, top: `${to.y}%` }}>
        {EMBERS.map((ember, index) => (
          <i
            key={index}
            style={
              {
                '--dx': ember.dx,
                '--rise': ember.rise,
                '--size': ember.size,
                '--delay': ember.delay,
                '--dur': ember.duration,
              } as CSSProperties
            }
          />
        ))}
      </span>

      <WhiteGlove
        className={`fx-glove is-${kind}`}
        style={{ left: `${to.x + 6}%`, top: `${to.y + 6}%` }}
      />

      <span className="fx-title-wrap">
        <strong className="fx-title">{TITLE[kind]}</strong>
      </span>

      {animation.explanation && (
        <span className="fx-explain" role="note">
          <strong>{animation.explanation.headline}</strong>
          <span>{animation.explanation.body}</span>
        </span>
      )}
    </div>
  );
}
