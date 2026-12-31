import { BookOpen, Info, Layers, Sparkles, Swords, Target } from 'lucide-react';
import { Badge, Card, CardHeader, Notice, ScoreBar } from '../../components/ui';
import type { ScoutData } from '../../lib/scout';
import { OpeningTable } from './OpeningTable';

export function OpeningsTab({
  scout,
  sample,
  showAllWhite,
  showAllBlack,
  onToggleWhite,
  onToggleBlack,
}: {
  scout: ScoutData;
  sample: ScoutData['sample'];
  showAllWhite: boolean;
  showAllBlack: boolean;
  onToggleWhite: () => void;
  onToggleBlack: () => void;
}) {
  return (
    <div className="scout-tab-body">
      <Card className="openings-card">
        <CardHeader icon={<BookOpen size={18} />} title="Opening repertoire" subtitle={`ECO codes come from the game headers or the bundled Lichess CC0 opening table. Score = wins + half of draws. n=${sample.games} games in the current filter. Results show what happened in this sample, not proof that an opening caused it.`} />
        {sample.games < 5 && (
          <p className="small-warning"><Info size={13} /> Small sample: fewer than 5 games. Treat these opening results as leads, not proof.</p>
        )}
        <div className="openings-two-col">
          <div>
            <h4 className="subhead"><span className="color-dot color-white" /> As White <small>{sample.whiteGames} games</small></h4>
            <OpeningTable
              rows={scout.openings.variations.filter((r) => r.color === 'w')}
              limit={8}
              showAll={showAllWhite}
              onToggle={onToggleWhite}
              emptyText="No games as White in this sample."
            />
          </div>
          <div>
            <h4 className="subhead"><span className="color-dot color-black" /> As Black <small>{sample.blackGames} games</small></h4>
            <OpeningTable
              rows={scout.openings.variations.filter((r) => r.color === 'b')}
              limit={8}
              showAll={showAllBlack}
              onToggle={onToggleBlack}
              emptyText="No games as Black in this sample."
            />
          </div>
        </div>
      </Card>

      <div className="scout-two-col">
        <Card className="traps-card">
          <CardHeader icon={<Target size={18} />} title="Punished opening mistakes" subtitle="Engine check: the opponent blundered inside the first 16 plies (first 8 moves), and the player did not lose the game." />
          {sample.analyzedGames === 0 ? (
            <Notice tone="info" icon={<Info size={16} />}>
              No games in this sample are engine-analyzed yet, so trap lines cannot be verified. Run background analysis from the Analysis page; trap counts will appear here without guessing.
            </Notice>
          ) : scout.openings.traps.length === 0 ? (
            <p className="muted-note">No opponent opening blunder (inside 16 plies) led to a win or draw in the {sample.analyzedGames} analyzed games. That is a real zero for this sample, not missing data.</p>
          ) : (
            <div className="trap-list">
              {scout.openings.traps.slice(0, 8).map((t) => (
                <div className="trap-row" key={`${t.eco}-${t.name}`}>
                  <span className="eco-code">{t.eco || '—'}</span>
                  <div>
                    <strong>{t.name}</strong>
                    <span>{t.games} game{t.games === 1 ? '' : 's'} · {t.wins}W {t.draws}D 0L · {t.blunders} opponent opening blunder{t.blunders === 1 ? '' : 's'}</span>
                  </div>
                  <Badge tone="green">{t.scorePct.toFixed(0)}% score</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="gambits-card">
          <CardHeader icon={<Sparkles size={18} />} title="Gambits in the repertoire" subtitle="Opening names containing “Gambit”. Results are actual games, not an evaluation of the gambit." />
          {scout.openings.gambits.length === 0 ? (
            <p className="muted-note">No gambit lines were played in this sample.</p>
          ) : (
            <div className="gambit-list">
              {scout.openings.gambits.slice(0, 10).map((g) => (
                <div className="gambit-row" key={g.key}>
                  <div>
                    <strong>{g.name}</strong>
                    <span>{g.color === 'w' ? 'White' : 'Black'} · ECO {g.eco || '—'} · n={g.games}</span>
                  </div>
                  <div className="gambit-score">
                    <strong>{g.scorePct.toFixed(0)}%</strong>
                    <span>{g.wins}W {g.draws}D {g.losses}L</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="counters-card">
        <CardHeader icon={<Swords size={18} />} title="Recommended counters" subtitle="Opponent first moves or replies inside an opening family where the player has at least 3 games and scores lowest. Treat 3 to 5 games as leads, not proof." />
        {scout.openings.counters.length === 0 ? (
          <p className="muted-note">No opening family and opponent move pair has at least 3 games in this sample yet.</p>
        ) : (
          <div className="counter-grid">
            {scout.openings.counters.map((c) => (
              <div className="counter-item" key={`${c.color}-${c.family}-${c.reply}`}>
                <div className="counter-top">
                  <Badge tone={c.color === 'w' ? 'neutral' : 'green'}>{c.color === 'w' ? 'They are White' : 'They are Black'}</Badge>
                  <span className="eco-code">{c.reply}</span>
                </div>
                <strong>{c.family}</strong>
                <p>
                  Against {c.family}, when the opponent plays <strong>{c.reply}</strong>, the player scores{' '}
                  <span className={c.scorePct <= 35 ? 'bad-text' : ''}>{c.scorePct.toFixed(0)}%</span> ({c.wins}W {c.draws}D {c.losses}L, n={c.games}).
                </p>
                <div className="counter-bar"><i style={{ width: `${c.scorePct}%` }} /></div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="families-card">
        <CardHeader icon={<Layers size={18} />} title="Opening families" subtitle="Repertoire grouped by opening family and color. Each row counts one color and family pair. Score = wins + half of draws." />
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Family</th>
                <th>Color</th>
                <th className="num">Games</th>
                <th className="num">Share of sample</th>
                <th className="num">Score</th>
                <th>W / D / L</th>
              </tr>
            </thead>
            <tbody>
              {scout.openings.families.map((f) => (
                <tr key={f.key}>
                  <td><strong>{f.family}</strong></td>
                  <td>{f.color === 'w' ? 'White' : 'Black'}</td>
                  <td className="num">{f.games}</td>
                  <td className="num">{((f.games / sample.games) * 100).toFixed(1)}%</td>
                  <td className={`num ${f.scorePct >= 60 ? 'good-text' : f.scorePct <= 35 ? 'bad-text' : ''}`}>{f.scorePct.toFixed(0)}%</td>
                  <td><div className="wdl-cell"><span>{f.wins} / {f.draws} / {f.losses}</span><ScoreBar wins={f.wins} draws={f.draws} losses={f.losses} showLegend={false} height={5} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
