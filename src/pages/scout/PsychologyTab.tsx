import { Activity, Brain, Info } from 'lucide-react';
import { Card, CardHeader, Notice } from '../../components/ui';
import { RadarChart } from '../../components/Radar';
import type { ScoutData } from '../../lib/scout';

export function PsychologyTab({ scout }: { scout: ScoutData }) {
  return (
    <div className="scout-tab-body">
      <div className="psych-grid">
        <Card className="psych-radar-card">
          <CardHeader icon={<Brain size={18} />} title="Psychology radar" subtitle="Six axes, each scored 0–100 so that higher is stronger. Raw values and denominators are in the tiles." />
          <RadarChart points={scout.psychology.radar} />
          <div className="radar-detail-list">
            {scout.psychology.radar.map((p) => (
              <div className="radar-detail" key={p.key}>
                <div>
                  <strong>{p.label}</strong>
                  <span>{p.raw}</span>
                </div>
                <p>{p.detail}</p>
                <small>{p.sample}</small>
              </div>
            ))}
          </div>
        </Card>

        <div className="psych-side">
          <Card className="psych-tiles-card">
            <CardHeader icon={<Activity size={18} />} title="Psychology tiles" subtitle="Seven raw measures. Stability and tilt need engine analysis; the rest come from results, terminations and clocks." />
            <div className="psych-tile-grid">
              {scout.psychology.tiles.map((t) => (
                <div className={`psych-tile tone-${t.tone}`} key={t.key}>
                  <span className="psych-tile-label">{t.label}</span>
                  <strong>{t.value}</strong>
                  <p>{t.detail}</p>
                  <small>{t.sample}</small>
                </div>
              ))}
            </div>
          </Card>
          <Notice tone="info" icon={<Info size={16} />}>
            <strong>How to read this.</strong> The radar combines <em>time trouble</em> and <em>timeouts</em> into “Clock composure”, and shows <em>resignations</em> as “Fighting spirit” (100 minus the resignation share of losses). The tiles keep all seven raw values separate. Stability needs at least two analyzed games; tilt needs a first blunder with at least two player moves before it and two after it. Lower sample sizes make these measures noisy, not wrong.
          </Notice>
        </div>
      </div>
    </div>
  );
}
