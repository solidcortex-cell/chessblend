import type { RadarPoint } from '../lib/scout';

function polar(cx: number, cy: number, radius: number, angleDeg: number) {
  const a = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) };
}

function pointsFor(values: number[], cx: number, cy: number, radius: number, count: number): string {
  return values
    .map((v, i) => {
      const p = polar(cx, cy, (Math.max(0, Math.min(100, v)) / 100) * radius, (360 / count) * i);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');
}

export function RadarChart({ points }: { points: RadarPoint[] }) {
  const count = points.length;
  const width = 420;
  const height = 360;
  const cx = width / 2;
  const cy = 176;
  const radius = 112;
  const levels = [20, 40, 60, 80, 100];
  const values = points.map((p) => p.value ?? 0);
  const hasMissing = points.some((p) => p.value === null);

  return (
    <div className="radar-wrap">
      <svg viewBox={`0 0 ${width} ${height}`} className="radar-svg" role="img" aria-label="Psychology radar chart">
        <defs>
          <radialGradient id="radar-fill" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#8be36b" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#8be36b" stopOpacity="0.08" />
          </radialGradient>
        </defs>
        {levels.map((level) => (
          <polygon
            key={level}
            points={pointsFor(points.map(() => level), cx, cy, radius, count)}
            fill={level === 100 ? 'rgba(255,255,255,0.015)' : 'none'}
            stroke="rgba(255,255,255,0.09)"
            strokeWidth="1"
          />
        ))}
        {points.map((p, i) => {
          const edge = polar(cx, cy, radius, (360 / count) * i);
          return <line key={p.key} x1={cx} y1={cy} x2={edge.x} y2={edge.y} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />;
        })}
        <polygon
          points={pointsFor(values, cx, cy, radius, count)}
          fill="url(#radar-fill)"
          stroke="#8be36b"
          strokeWidth="2.2"
          strokeDasharray={hasMissing ? '5 5' : undefined}
          strokeLinejoin="round"
        />
        {points.map((p, i) => {
          const angle = (360 / count) * i;
          const valuePoint = polar(cx, cy, ((p.value ?? 0) / 100) * radius, angle);
          const labelPos = polar(cx, cy, radius + 38, angle);
          const anchor = labelPos.x > cx + 12 ? 'start' : labelPos.x < cx - 12 ? 'end' : 'middle';
          return (
            <g key={p.key}>
              <circle cx={valuePoint.x} cy={valuePoint.y} r="4.2" fill="#0d1210" stroke="#8be36b" strokeWidth="2.2" />
              <text
                x={labelPos.x}
                y={labelPos.y - (p.value === null ? 1 : 2)}
                textAnchor={anchor}
                className="radar-label"
              >
                {p.label}
              </text>
              <text
                x={labelPos.x}
                y={labelPos.y + 12}
                textAnchor={anchor}
                className="radar-value"
              >
                {p.value === null ? 'pending' : `${Math.round(p.value)}`}
              </text>
            </g>
          );
        })}
        <circle cx={cx} cy={cy} r="2.2" fill="rgba(255,255,255,0.3)" />
      </svg>
      {hasMissing && (
        <p className="radar-note">Dashed points have no engine analysis yet and are plotted at zero. Run analysis to complete the chart.</p>
      )}
    </div>
  );
}
