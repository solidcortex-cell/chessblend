import type { CSSProperties } from 'react';
import type { PieceSymbol } from 'chess.js';
import type { Color } from '../types';
import { boardCoordinates } from '../lib/chess';
import type { BrilliantFxStyle, SpecialAnimation } from '../lib/specialAnimations';
import { Piece } from './Pieces';

const TITLE: Record<SpecialAnimation['kind'], string> = {
  brilliant: 'BRILLIANT!!',
  blunder: 'BLUNDER!!',
};

/** The wooden frame takes 3.5714% on each side of the board. */
const FIELD_INSET = 3.5714;
const FIELD_STEP = (100 - FIELD_INSET * 2) / 8;

/** Fixed ember directions so renders stay deterministic. */
const EMBERS = Array.from({ length: 30 }, (_, index) => {
  const angle = index * 2.39996;
  const spread = 5 + (index % 6) * 5;
  return {
    dx: `${(Math.cos(angle) * spread).toFixed(1)}cqw`,
    rise: `${(18 + (index % 5) * 8).toFixed(1)}cqw`,
    size: `${(0.7 + (index % 4) * 0.35).toFixed(2)}cqw`,
    delay: `${(0.45 + (index % 7) * 0.12).toFixed(2)}s`,
    duration: `${(0.9 + (index % 4) * 0.16).toFixed(2)}s`,
  };
});

/** Embers that rise from the burning tiles across the whole board. */
const BOARD_EMBERS = Array.from({ length: 22 }, (_, index) => ({
  left: 7 + ((index * 37) % 86),
  top: 44 + ((index * 23) % 48),
  drift: `${(-4 + ((index * 7) % 9)).toFixed(1)}cqw`,
  rise: `${(18 + (index % 5) * 7).toFixed(1)}cqw`,
  size: `${(0.5 + (index % 4) * 0.3).toFixed(2)}cqw`,
  delay: `${(0.45 + (index % 8) * 0.14).toFixed(2)}s`,
  duration: `${(1.0 + (index % 3) * 0.2).toFixed(2)}s`,
}));

const NOVA_RAYS = Array.from({ length: 12 }, (_, index) => `${index * 30}deg`);

/** Path points for the phantom afterimages, along the same arc as the jumper. */
const GHOST_TS = [0.25, 0.45, 0.65, 0.82];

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

/** Jagged lightning bolts from the old square to the target square (viewBox 0 0 8 8). */
function lightningBolts(fx: number, fy: number, cx: number, cy: number): string[] {
  const dx = cx - fx;
  const dy = cy - fy;
  const length = Math.hypot(dx, dy) || 1;
  const px = -dy / length;
  const py = dx / length;
  const clamp = (value: number) => Math.max(0.1, Math.min(7.9, value));
  const bolt = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    amp: number,
    seed: number,
  ) => {
    const points = [`${clamp(x1).toFixed(2)},${clamp(y1).toFixed(2)}`];
    const steps = 6;
    for (let step = 1; step < steps; step++) {
      const t = step / steps;
      const envelope = Math.sin(Math.PI * t);
      const direction = step % 2 === 0 ? 0.4 : -0.55;
      const jitter = (Math.sin((step + seed) * 2.7) * 0.5 + direction) * amp * envelope;
      points.push(
        `${clamp(x1 + (x2 - x1) * t + px * jitter).toFixed(2)},${clamp(y1 + (y2 - y1) * t + py * jitter).toFixed(2)}`,
      );
    }
    points.push(`${clamp(x2).toFixed(2)},${clamp(y2).toFixed(2)}`);
    return points.join(' ');
  };
  const branchX = fx + dx * 0.55;
  const branchY = fy + dy * 0.55;
  return [
    bolt(fx, fy, cx, cy, 0.44, 1),
    bolt(branchX, branchY, branchX + dx * 0.24 + px * 0.8, branchY + dy * 0.24 + py * 0.8, 0.26, 4),
    bolt(branchX + dx * 0.08, branchY + dy * 0.08, branchX + dx * 0.32 - px * 0.65, branchY + dy * 0.32 - py * 0.65, 0.24, 7),
  ];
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
  const style: BrilliantFxStyle = animation.style ?? 'aura';
  const at = (square: string) => {
    const pos = boardCoordinates(square, orientation);
    return {
      x: FIELD_INSET + (pos.file + 0.5) * FIELD_STEP,
      y: FIELD_INSET + (pos.rank + 0.5) * FIELD_STEP,
      gx: pos.file + 0.5,
      gy: pos.rank + 0.5,
    };
  };
  const from = at(animation.from);
  const to = at(animation.to);
  const cx = to.gx;
  const cy = to.gy;
  const fx = from.gx;
  const fy = from.gy;
  const piece: PieceSymbol = animation.piece ?? 'n';
  const targets = (animation.targets ?? []).filter((square) => square !== animation.to).slice(0, 2);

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

  // Afterimage positions along the arc used by the phantom glide.
  const arcPoint = (t: number) => {
    const midX = (from.x + to.x) / 2;
    const midY = (from.y + to.y) / 2 - 5.5;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    return {
      x: a * from.x + b * midX + c * to.x,
      y: a * from.y + b * midY + c * to.y,
    };
  };

  const bolts = lightningBolts(fx, fy, cx, cy);

  return (
    <div
      key={animation.id}
      className={`board-special is-${kind} fx-style-${style}`}
      style={
        {
          '--fx-x': `${to.x}%`,
          '--fx-y': `${to.y}%`,
          '--from-x': `${from.x}%`,
          '--from-y': `${from.y}%`,
          '--mid-x': `${(from.x + to.x) / 2}%`,
          '--mid-y': `${(from.y + to.y) / 2 - 5.5}%`,
          '--to-x': `${to.x}%`,
          '--to-y': `${to.y}%`,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <span className="fx-shade" />
      <span className="fx-heat" />
      <span className="fx-fire-bloom" />
      <span className="fx-tiles" />
      <span className="fx-flame-edge" />
      <span className="fx-aura" />

      {kind === 'blunder' && (
        <svg className="fx-cracks" viewBox="0 0 8 8" preserveAspectRatio="none">
          {crackLines(cx, cy).map((points, index) => (
            <polyline key={index} points={points} style={{ animationDelay: `${index * 0.03}s` }} />
          ))}
        </svg>
      )}

      {style === 'lightning' && (
        <svg className="fx-bolts" viewBox="0 0 8 8" preserveAspectRatio="none">
          {bolts.map((points, index) => (
            <polyline
              key={index}
              points={points}
              pathLength={1}
              className={index === 0 ? 'b-main' : `b-branch b-branch-${index}`}
            />
          ))}
        </svg>
      )}

      {style === 'laser' && (
        <>
          <svg className="fx-laser" viewBox="0 0 8 8" preserveAspectRatio="none">
            <line className="laser-glow" x1={fx.toFixed(2)} y1={fy.toFixed(2)} x2={cx.toFixed(2)} y2={cy.toFixed(2)} pathLength={1} />
            <line className="laser-core" x1={fx.toFixed(2)} y1={fy.toFixed(2)} x2={cx.toFixed(2)} y2={cy.toFixed(2)} pathLength={1} />
          </svg>
          <span className="fx-orb" />
        </>
      )}

      {style === 'nova' && (
        <span className="fx-nova" style={{ left: `${to.x}%`, top: `${to.y}%` }}>
          <i className="fx-nova-core" />
          <i className="fx-nova-ring r1" />
          <i className="fx-nova-ring r2" />
          <i className="fx-nova-ring r3" />
          {NOVA_RAYS.map((angle) => (
            <b key={angle} style={{ '--a': angle } as CSSProperties} />
          ))}
        </span>
      )}

      <svg className="fx-trail" viewBox="0 0 8 8" preserveAspectRatio="none">
        <line x1={fx.toFixed(2)} y1={fy.toFixed(2)} x2={cx.toFixed(2)} y2={cy.toFixed(2)} />
        <polygon points={arrowHead} />
      </svg>

      <span className="fx-square" style={{ left: `${to.x}%`, top: `${to.y}%` }} />

      {targets.map((square, index) => {
        const spot = at(square);
        return (
          <span
            key={square}
            className="fx-target"
            style={{ left: `${spot.x}%`, top: `${spot.y}%`, '--i': index } as CSSProperties}
          >
            <i />
            <i />
          </span>
        );
      })}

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

      <span className="fx-board-embers">
        {BOARD_EMBERS.map((ember, index) => (
          <i
            key={index}
            style={
              {
                left: `${ember.left}%`,
                top: `${ember.top}%`,
                '--dx': ember.drift,
                '--rise': ember.rise,
                '--size': ember.size,
                '--delay': ember.delay,
                '--dur': ember.duration,
              } as CSSProperties
            }
          />
        ))}
      </span>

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

      <span className="fx-flash">
        <Piece type={piece} color={animation.color} />
      </span>

      {style === 'phantom' &&
        GHOST_TS.map((t, index) => {
          const spot = arcPoint(t);
          return (
            <span
              key={index}
              className={`fx-ghost is-${animation.color}`}
              style={
                {
                  left: `${spot.x}%`,
                  top: `${spot.y}%`,
                  '--delay': `${(0.6 + 1.05 * t).toFixed(2)}s`,
                } as CSSProperties
              }
            >
              <Piece type={piece} color={animation.color} />
            </span>
          );
        })}

      <span className={`fx-jumper is-${animation.color}`}>
        <Piece type={piece} color={animation.color} />
      </span>

      <WhiteGlove
        className={`fx-glove is-${kind}`}
        style={{ left: `${to.x + 5}%`, top: `${to.y + 5}%` }}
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
