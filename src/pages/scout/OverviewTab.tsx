import { Activity, Crosshair, Layers, Lightbulb, Repeat, Shield, TrendingDown, TrendingUp, TriangleAlert } from 'lucide-react';
import { Card, CardHeader, ProgressBar } from '../../components/ui';
import { GAME_PHASES, PHASE_LABEL } from '../../lib/analysis';
import { formatPct } from '../../lib/chess';
import type { estimateFromFilteredGames, ScoutData } from '../../lib/scout';
import type { ArchetypeResult } from '../../lib/archetypes';
import { InsightList } from './InsightList';
import { countInsights, overallStyleExplanation } from './scoutShared';

export function OverviewTab({
  scout,
  sample,
  eloEstimate,
  archetypeResult,
}: {
  scout: ScoutData;
  sample: ScoutData['sample'];
  eloEstimate: ReturnType<typeof estimateFromFilteredGames>;
  archetypeResult: ArchetypeResult | null;
}) {
  return (
    <div className="scout-tab-body">
      <Card className="scout-elo-card">
        <CardHeader
          icon={<Shield size={18} />}
          title={`Estimated Elo from ${sample.games} selected game${sample.games === 1 ? '' : 's'}`}
          subtitle={`Uses only Stockfish move quality from the current filtered sample. Chess.com and Lichess ratings are never used.${sample.analyzedGames < sample.games ? ` ${sample.analyzedGames} of ${sample.games} selected games are analyzed so far.` : ''}`}
        />
        {eloEstimate ? (
          <>
            <div className="phase-elo-grid">
              <div className="phase-elo-main">
                <span>Overall Elo</span>
                <strong>{Math.round(eloEstimate.elo)}</strong>
                <small>{eloEstimate.games} analyzed game{eloEstimate.games === 1 ? '' : 's'} · ±{Math.round(eloEstimate.stdev)} spread · {eloEstimate.accuracy.toFixed(1)}% accuracy</small>
              </div>
              {GAME_PHASES.map((phase) => {
                const data = eloEstimate.phases[phase];
                return (
                  <div className="phase-elo-item" key={phase}>
                    <span>{PHASE_LABEL[phase]} Elo</span>
                    <strong>{data.elo !== null ? Math.round(data.elo) : '—'}</strong>
                    <small>
                      {data.elo !== null && data.accuracy !== null && data.acpl !== null
                        ? `${data.moves} moves · ${data.games} game${data.games === 1 ? '' : 's'} · ${data.accuracy.toFixed(1)}% acc · ${data.acpl.toFixed(1)} cp`
                        : 'No analyzed moves in this phase yet'}
                    </small>
                  </div>
                );
              })}
            </div>
            <p className="scout-elo-note">
              Opening = before ply 20 with at least 26 non-pawn material points. Endgame = from ply 24 with 13 or fewer. Other moves count as middlegame. Each phase Elo uses only that phase&apos;s moves in the selected games.
            </p>
          </>
        ) : (
          <p className="muted-note">
            No analyzed games in this sample yet. Stockfish analysis grades the moves first; the Elo estimate then uses those selected games only.
          </p>
        )}
      </Card>

      <div className="scout-overview-top">
        <Card className="predict-card">
          <div className="mini-kicker"><Repeat size={15} /> Predictability</div>
          <div className="big-metric">
            {scout.overview.predictability.value !== null ? `${Math.round(scout.overview.predictability.value * 100)}%` : '—'}
          </div>
          <ProgressBar value={(scout.overview.predictability.value ?? 0) * 100} height={9} />
          <p>
            {scout.overview.predictability.value !== null
              ? `Average share of the most frequent move at positions the player reached at least twice. Weighted across ${scout.overview.predictability.positions} repeated position${scout.overview.predictability.positions === 1 ? '' : 's'} (${scout.overview.predictability.playerMoves} player-move instances).`
              : 'No position has been reached twice in this sample yet, so predictability cannot be measured.'}
          </p>
          {scout.overview.predictability.positions < 5 && scout.overview.predictability.value !== null && (
            <span className="small-warning"><TriangleAlert size={13} /> Small sample: fewer than 5 repeated positions.</span>
          )}
        </Card>

        <Card className="repertoire-card">
          <div className="mini-kicker"><Layers size={15} /> Repertoire &amp; repetitiveness</div>
          <div className="repertoire-main">
            <div className="big-metric">
              {scout.overview.repetitiveness.share !== null ? `${Math.round(scout.overview.repetitiveness.share * 100)}%` : '—'}
            </div>
            <div>
              <strong>{scout.overview.repetitiveness.topFamily ?? 'No opening data'}</strong>
              <span>most-played opening family · n={sample.games} games</span>
            </div>
          </div>
          <div className="repertoire-facts">
            <div><span>Distinct families (2+ games)</span><strong>{scout.overview.repetitiveness.distinctFamilies}</strong></div>
            <div><span>Top-family share</span><strong>{scout.overview.repetitiveness.share !== null ? formatPct(scout.overview.repetitiveness.share * 100, 1) : '—'}</strong></div>
            <div><span>Repertoire verdict</span><strong>{scout.overview.repetitiveness.limited ? 'Limited repertoire' : 'Reasonably varied'}</strong></div>
          </div>
          <p>
            {scout.overview.repetitiveness.limited
              ? 'A limited repertoire means three or fewer families with 2+ games, or one family taking at least 60% of the sample. Deviating early can reach positions with little history.'
              : 'No narrow-repertoire flag: the player spreads games across more than three families and no single family reaches 60% of the sample.'}
          </p>
        </Card>
      </div>

      <div className="scout-two-col">
        <Card className="style-card">
          <CardHeader icon={<Activity size={18} />} title="Playing style" subtitle="Style indexes from 0 to 100, calculated from actual moves and results. They are not percentile ranks." />
          <p className="style-overall"><strong>Overall style.</strong> {overallStyleExplanation(scout, archetypeResult)}</p>
          <div className="style-list">
            {scout.overview.style.map((s) => (
              <div className="style-row" key={s.key}>
                <div className="style-head">
                  <strong>{s.label}</strong>
                  <span>{s.value !== null ? s.value : 'Pending'}</span>
                </div>
                <ProgressBar value={s.value ?? 0} height={8} />
                <p className="style-explanation">{s.explanation}</p>
                <p>{s.description}</p>
                <small>{s.sample}</small>
              </div>
            ))}
          </div>
        </Card>

        <div className="scout-stack">
          <Card className="strengths-card">
            <CardHeader icon={<TrendingUp size={18} />} title="Strengths" subtitle={`${countInsights(scout.overview.strengths, 'positive')} positive signal${countInsights(scout.overview.strengths, 'positive') === 1 ? '' : 's'} from the current sample`} />
            <InsightList items={scout.overview.strengths} />
          </Card>
          <Card className="weaknesses-card">
            <CardHeader icon={<TrendingDown size={18} />} title="Weaknesses" subtitle={`${countInsights(scout.overview.weaknesses, 'negative')} negative signal${countInsights(scout.overview.weaknesses, 'negative') === 1 ? '' : 's'} from the current sample`} />
            <InsightList items={scout.overview.weaknesses} />
          </Card>
        </div>
      </div>

      <Card className="advice-card">
        <CardHeader icon={<Lightbulb size={18} />} title="How to beat them" subtitle="Personalised from the signals above. Recommended responses, openings and gambits use the same game sample, with sample sizes shown." />
        <div className="advice-grid">
          {scout.overview.advice.map((a, i) => (
            <div className="advice-item" key={i}>
              <span className="advice-no">{String(i + 1).padStart(2, '0')}</span>
              <div>
                <strong>{a.title}</strong>
                <p>{a.detail}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="beat-recommendations">
          <div className="beat-rec-col">
            <h4>Recommended responses</h4>
            {scout.overview.recommendations.responses.length === 0 ? (
              <p className="muted-note">No opening family and opponent reply pair has at least 3 games yet.</p>
            ) : (
              scout.overview.recommendations.responses.map((r) => (
                <div className="beat-rec-item" key={`${r.color}-${r.family}-${r.reply}`}>
                  <strong>{r.reply} against {r.family}</strong>
                  <span>
                    They are {r.color === 'w' ? 'White' : 'Black'} and score {r.scorePct.toFixed(0)}% ({r.wins}W {r.draws}D {r.losses}L, n={r.games}).
                  </span>
                </div>
              ))
            )}
          </div>
          <div className="beat-rec-col">
            <h4>Recommended openings</h4>
            {scout.overview.recommendations.openings.length === 0 ? (
              <p className="muted-note">No opening family has at least 2 games yet.</p>
            ) : (
              scout.overview.recommendations.openings.map((o) => (
                <div className="beat-rec-item" key={o.key}>
                  <strong>{o.family}</strong>
                  <span>
                    They are {o.color === 'w' ? 'White' : 'Black'} and score {o.scorePct.toFixed(0)}% ({o.wins}W {o.draws}D {o.losses}L, n={o.games}).
                  </span>
                </div>
              ))
            )}
          </div>
          <div className="beat-rec-col">
            <h4>Gambits to prepare for</h4>
            {scout.overview.recommendations.gambits.length === 0 ? (
              <p className="muted-note">No gambit lines in this sample.</p>
            ) : (
              scout.overview.recommendations.gambits.map((g) => (
                <div className="beat-rec-item" key={g.key}>
                  <strong>{g.name}</strong>
                  <span>
                    {g.color === 'w' ? 'White' : 'Black'} · they score {g.scorePct.toFixed(0)}% ({g.wins}W {g.draws}D {g.losses}L, n={g.games}).
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </Card>

      <div className="scout-two-col">
        <Card className="endgame-card">
          <CardHeader icon={<Shield size={18} />} title="Endgame behaviour" subtitle={`Endgame = 13 or fewer non-pawn, non-king material points, first reached after ply 24 (or at move 1).`} />
          <div className="endgame-stats">
            <div><span>Games reaching an endgame</span><strong>{scout.endgames.games}</strong><small>{scout.endgames.wins}W {scout.endgames.draws}D {scout.endgames.losses}L · score {formatPct(scout.endgames.scorePct)}</small></div>
            <div><span>Conversion (entered +2 or more)</span><strong>{scout.endgames.conversionPct !== null ? `${scout.endgames.conversionPct.toFixed(0)}%` : '—'}</strong><small>{scout.endgames.upWins} wins, {scout.endgames.upDraws} draws from {scout.endgames.upGames} games</small></div>
            <div><span>Saves (entered −2 or worse)</span><strong>{scout.endgames.savePct !== null ? `${scout.endgames.savePct.toFixed(0)}%` : '—'}</strong><small>{scout.endgames.downWins} wins, {scout.endgames.downDraws} draws from {scout.endgames.downGames} games</small></div>
            <div><span>Level endgame entries</span><strong>{scout.endgames.equalGames}</strong><small>balance between −1 and +1 pawns at the first endgame position</small></div>
            <div><span>Endgame ACPL slice</span><strong>{scout.endgames.acpl !== null ? `${scout.endgames.acpl.toFixed(1)} cp` : 'Pending'}</strong><small>{scout.endgames.analyzedEndgameMoves ? `${scout.endgames.analyzedEndgameMoves} analyzed player moves from ply 40 on (approximate endgame slice)` : 'No analyzed moves from ply 40 onward yet'}</small></div>
          </div>
        </Card>

        <Card className="tendencies-card">
          <CardHeader icon={<Crosshair size={18} />} title="Positional tendencies" subtitle="Move preferences counted from every replayed player move in the sample." />
          <div className="tendency-list">
            {scout.overview.tendencies.map((t, i) => (
              <div className="tendency-row" key={i}>
                <span>{t.label}</span>
                <strong>{t.value}</strong>
                <small>{t.detail}</small>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
