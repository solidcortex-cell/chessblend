import type { RadarPoint } from '../../../lib/scout';
import { Facts } from '../parts';
import type { Report } from '../useReport';

const SIZE = 420;
const CENTER = SIZE / 2;
const RADIUS = 130;

function spot(index: number, count: number, distance: number): [number, number] {
  const angle = (index / count) * 2 * Math.PI - Math.PI / 2;
  return [CENTER + Math.cos(angle) * distance, CENTER + Math.sin(angle) * distance];
}

function ring(count: number, distance: (i: number) => number): string {
  return Array.from({ length: count }, (_, i) => spot(i, count, distance(i)).map((v) => v.toFixed(1)).join(',')).join(' ');
}

function Radar({ points }: { points: RadarPoint[] }) {
  const n = points.length;
  return (
    <svg className="radar" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={points.map((p) => `${p.label}: ${p.value === null ? 'not known' : Math.round(p.value)}`).join(', ')}>
      {[1, 0.5].map((level) => <polygon key={level} points={ring(n, () => RADIUS * level)} className="radar-ring" />)}
      <polygon points={ring(n, (i) => ((points[i].value ?? 0) / 100) * RADIUS)} className="radar-shape" />
      {points.map((p, i) => {
        const [x, y] = spot(i, n, RADIUS + 30);
        const [px, py] = spot(i, n, ((p.value ?? 0) / 100) * RADIUS);
        return (
          <g key={p.key}>
            {p.value !== null && <circle cx={px} cy={py} r="5" className="radar-dot"><title>{`${p.label}: ${Math.round(p.value)}`}</title></circle>}
            <text x={x} y={y} textAnchor="middle" className="radar-name">{p.label}</text>
            <text x={x} y={y + 19} textAnchor="middle" className="radar-value">{p.value === null ? '?' : Math.round(p.value)}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Plain descriptions for the measures. The report's own wording is kept for anything new. */
const TILE: Record<string, [name: string, note: string]> = {
  stability: ['Strength from game to game', 'The average, and how much it swings. Less swing is steadier.'],
  tilt: ['Slip after a blunder', 'How much accuracy drops right after the first blunder.'],
  recovery: ['Bounces back', 'Their score in the game straight after a loss.'],
  trouble: ['Short of time', 'Moves played with under a fifth of the clock left.'],
  timeouts: ['Lost on time', 'Games where the clock ran out.'],
  resignations: ['Gives up', 'Losses that ended with them resigning.'],
  streaks: ['Longest losing run', 'Losses in a row.'],
};

export function Mindset({ report }: { report: Report }) {
  const { radar, tiles } = report.scout.psychology;
  const missing = radar.some((p) => p.value === null);
  return (
    <div className="section two is-top">
      <section>
        <h2>How they hold up</h2>
        <Radar points={radar} />
        <p className="muted small">{`Each corner goes from 0 to 100, and further out is stronger.${missing ? ' A question mark means more checked games are needed.' : ''}`}</p>
      </section>
      <section>
        <h2>Under pressure</h2>
        <Facts items={tiles.map((t) => ({ label: TILE[t.key]?.[0] ?? t.label, value: <span className={t.tone === 'good' ? 'good' : t.tone === 'bad' ? 'bad' : ''}>{t.value}</span>, note: TILE[t.key]?.[1] ?? t.detail }))} />
      </section>
    </div>
  );
}
