import { Activity, Brain, Info } from 'lucide-react';
import { Card, CardHeader, Notice } from '../../components/ui';
import { RadarChart } from '../../components/Radar';
import type { ScoutData } from '../../lib/scout';

export function PsychologyTab({ scout }: { scout: ScoutData }) {
  return (
    <div className="scout-tab-body">
      <div className="psych-grid">
        <Card className="psych-radar-card">
          <CardHeader icon={<Brain size={18} />} title="Psychology radar" subtitle="Six scores from 0 to 100. Higher is better. Raw values and sample sizes sit below and in the tiles." />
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
            <CardHeader icon={<Activity size={18} />} title="Psychology tiles" subtitle="Seven raw measures. Stability and accuracy after a blunder need engine analysis. The rest come from results, game endings and clocks." />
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
            <strong>How to read this.</strong> The radar turns each measure into a 0–100 score. “Clock composure” combines low-time moves and timeouts. “Plays out losses” is 100 minus the share of losses ended by resignation; resigning a lost game can be sensible, so read it with the position and the clock. “Streak resistance” starts at 100 and drops 20 for each loss in the longest run. The tiles keep the raw values separate. Stability needs at least two analyzed games. Accuracy after a blunder needs at least two player moves before and two after the first blunder. Small samples make these numbers noisy, not wrong.
          </Notice>
        </div>
      </div>
    </div>
  );
}
