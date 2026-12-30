import { Fragment } from 'react';
import { GAME_PHASES, PHASE_LABEL } from '../../../lib/analysis';
import { plural, withoutSampleNotes } from '../../../lib/labels';
import type { CounterRow, OpeningRow } from '../../../lib/scout';
import { Ask, Bar } from '../../../components/ui';
import { Facts, Insights, ScoredList } from '../parts';
import type { Report } from '../useReport';

const pct = (value: number | null) => (value === null ? 'Not known yet' : `${Math.round(value)}%`);
const sideNote = (color: 'w' | 'b') => (color === 'w' ? 'when they are White' : 'when they are Black');
const fromCounter = (r: CounterRow) => ({ ...r, key: `${r.color}${r.family}${r.reply}`, name: `${r.reply} against the ${r.family}`, note: sideNote(r.color) });
const fromOpening = (r: OpeningRow) => ({ ...r, name: r.family, note: sideNote(r.color) });

export function Overview({ report }: { report: Report }) {
  const { scout, elo } = report;
  const { overview, endgames, sample } = scout;
  const { recommendations: rec, predictability, repetitiveness } = overview;
  return (
    <>
      <section className="section">
        <h2>How to beat them</h2>
        <ol className="advice">{overview.advice.map((a) => <li key={a.title}><h3>{a.title}</h3><p>{withoutSampleNotes(a.detail)}</p></li>)}</ol>
      </section>
      <div className="section two">
        <section><h2>Good at</h2><Insights items={overview.strengths} empty="Nothing stands out yet." /></section>
        <section><h2>Struggles with</h2><Insights items={overview.weaknesses} empty="Nothing stands out yet." /></section>
      </div>
      <section className="section">
        <h2>Style</h2>
        <dl className="style">
          {overview.style.map((s) => (
            <Fragment key={s.key}>
              <dt>{s.label}</dt>
              <dd>{s.value === null ? <span className="muted">Not known yet</span> : <><Bar value={s.value} label={s.label} /><span className="num">{s.value}</span></>}<p className="muted small">{s.explanation}</p></dd>
            </Fragment>
          ))}
        </dl>
      </section>
      <section className="section">
        <h2>More questions</h2>
        <Ask question="What should I play against them?">
          <div className="answer">
            {rec.responses.length > 0 && <section><h4>Replies they do badly against (their score)</h4><ScoredList rows={rec.responses.map(fromCounter)} /></section>}
            {rec.openings.length > 0 && <section><h4>Openings to steer them into (their score)</h4><ScoredList rows={rec.openings.map(fromOpening)} /></section>}
            {rec.responses.length + rec.openings.length === 0 && <p>There aren’t enough games in any one opening yet.</p>}
          </div>
        </Ask>
        <Ask question="Do they play gambits?">{rec.gambits.length ? <ScoredList rows={rec.gambits.map((g) => ({ ...g, note: sideNote(g.color) }))} /> : <p>None in these games.</p>}</Ask>
        <Ask question="How predictable are they?">
          <Facts items={[
            { label: 'Plays the same move again', value: pct(predictability.value === null ? null : predictability.value * 100), note: `In ${plural(predictability.positions, 'position')} they reached more than once` },
            { label: `Games that start with their favourite${repetitiveness.topFamily ? `, the ${repetitiveness.topFamily}` : ''}`, value: pct(repetitiveness.share === null ? null : repetitiveness.share * 100) },
            { label: 'Different openings they rely on', value: repetitiveness.distinctFamilies, note: repetitiveness.limited ? 'A narrow choice, so it’s easy to prepare' : 'A varied choice' },
          ]} />
        </Ask>
        <Ask question="How are they in endgames?">
          <Facts items={[
            { label: 'Games that reached one', value: endgames.games, note: `${endgames.wins} won, ${endgames.draws} drawn, ${endgames.losses} lost` },
            { label: 'Wins it when ahead', value: pct(endgames.conversionPct), note: `From ${plural(endgames.upGames, 'game')}` },
            { label: 'Saves it when behind', value: pct(endgames.savePct), note: `From ${plural(endgames.downGames, 'game')}` },
            { label: 'Started level', value: endgames.equalGames },
            { label: 'Lost per move', value: endgames.acpl === null ? 'Not known yet' : `${(endgames.acpl / 100).toFixed(2)} pawns` },
          ]} />
        </Ask>
        <Ask question="How strong are they in each part of the game?">
          {elo ? (
            <Facts items={GAME_PHASES.map((phase) => {
              const data = elo.phases[phase];
              return { label: PHASE_LABEL[phase], value: data.elo === null ? 'Not known yet' : Math.round(data.elo), note: data.accuracy === null ? undefined : `${Math.round(data.accuracy)}% accurate over ${plural(data.moves, 'move')}` };
            })} />
          ) : <p>This needs the engine to check some games first.</p>}
        </Ask>
        <Ask question="What are their habits?"><Facts items={overview.tendencies.map((t) => ({ label: t.label, value: t.value, note: t.detail }))} /></Ask>
        <p className="muted small report-basis">Based on {plural(sample.games, 'game')}, {sample.analyzedGames} of them checked by the engine. Website ratings are never used.</p>
      </section>
    </>
  );
}
