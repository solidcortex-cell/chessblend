import type { LegendBot } from '../data/legends';

/** Signature openings shown inside each legend biography. */
export function LegendOpenings({ legend }: { legend: Pick<LegendBot, 'openings' | 'name'> }) {
  if (!legend.openings.length) return null;
  return (
    <div className="legend-openings" aria-label={`Signature openings of ${legend.name}`}>
      <span className="legend-openings-label">Signature openings</span>
      <div className="legend-opening-list">
        {legend.openings.map((opening) => (
          <span className="legend-opening-chip" key={opening}>{opening}</span>
        ))}
      </div>
    </div>
  );
}
