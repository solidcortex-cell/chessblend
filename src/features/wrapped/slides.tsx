import type { ReactNode } from 'react';
import { formatDate } from '../../lib/chess';
import { plural } from '../../lib/labels';
import type { WrappedReport } from '../../lib/wrapped';
import { modelPortrait } from '../report/parts';

type SlideProps = { report: WrappedReport };

const pawns = (cp: number) => (cp >= 9000 ? 'a forced checkmate' : plural(Number((cp / 100).toFixed(cp >= 1000 ? 0 : 1)), 'pawn'));

function Missing({ title, children }: { title: string; children: ReactNode }) {
  return <><h2>{title}</h2><p>{children}</p></>;
}

function Cover({ report }: SlideProps) {
  return (
    <>
      <p>{report.playerName}</p>
      <h2 className="wrapped-huge num">{report.gameCount.toLocaleString()}</h2>
      <p className="wrapped-lead">{`games of chess${report.firstDate ? ` since ${formatDate(report.firstDate)}` : ''}`}</p>
      <p>{`${report.wins} won, ${report.draws} drawn, ${report.losses} lost`}</p>
    </>
  );
}

function Personality({ report }: SlideProps) {
  const { archetype, evidence, sampleNote } = report.personality;
  return (
    <div className="wrapped-split">
      <img src={modelPortrait(archetype.id)} alt={archetype.legend} />
      <div>
        <p>You play like</p>
        <h2>{archetype.legend}</h2>
        <p className="wrapped-lead">{archetype.name}</p>
        <p>{archetype.description}</p>
        <p className="wrapped-small">{evidence.slice(0, 2).join(' ')}{sampleNote ? ` ${sampleNote}` : ''}</p>
      </div>
    </div>
  );
}

function Identity({ report }: SlideProps) {
  return <><p>They should call you</p><h2>{report.identity.title}</h2><p>{report.identity.summary}</p><p className="wrapped-lead">{report.identity.traits.join(', ')}</p></>;
}

function Comeback({ report }: SlideProps) {
  const c = report.comeback;
  if (!c) return <Missing title="No great escapes yet">You haven’t come back from a losing position in the games checked so far.</Missing>;
  return <><p>You were losing by</p><h2>{pawns(c.deficitCp)}</h2><p className="wrapped-lead">{`and still ${c.result === 'win' ? 'won' : 'saved a draw'} against ${c.opponent}`}</p><p>{c.opening}{c.date ? `, ${formatDate(c.date)}` : ''}</p></>;
}

function Upset({ report }: SlideProps) {
  const u = report.upset;
  if (!u) return <Missing title="Your giant is still out there">No win yet against someone rated above you.</Missing>;
  return <><p>You beat someone rated</p><h2 className="wrapped-huge num">+{u.ratingGap}</h2><p className="wrapped-lead">above you</p><p>{`${u.opponent} was ${u.opponentRating}. You were ${u.playerRating}.${u.date ? ` ${formatDate(u.date)}.` : ''}`}</p></>;
}

function Nemesis({ report }: SlideProps) {
  const { opponent, opening } = report.nemesis;
  if (!opponent && !opening) return <Missing title="Nobody has your number">You haven’t met the same opponent or opening often enough to have a nemesis.</Missing>;
  return (
    <>
      <p>Your nemesis is</p>
      <h2>{opponent?.opponent ?? opening?.name}</h2>
      {opponent && <p className="wrapped-lead">{`You score ${Math.round(opponent.scorePct)}% over ${plural(opponent.games, 'game')}`}</p>}
      {opponent && opponent.openings.length > 0 && <p>{`Usually in the ${opponent.openings[0].name}.`}</p>}
      {opening && <p>{`The opening that hurts most: ${opening.name} with ${opening.color === 'w' ? 'White' : 'Black'}, ${Math.round(opening.scorePct)}% from ${plural(opening.games, 'game')}.`}</p>}
    </>
  );
}

function Mistake({ report }: SlideProps) {
  const m = report.mistake;
  if (!m) return <Missing title="Nothing to be ashamed of">No costly mistakes in the games checked so far.</Missing>;
  return <><p>Your most expensive move</p><h2>{m.moveLabel}</h2><p className="wrapped-lead">{`It cost ${m.cpl >= 1000 ? 'the game’s whole balance' : pawns(m.cpl)}`}</p><p>{`Against ${m.opponent} in the ${m.opening}. You ${m.result === 'win' ? 'won anyway' : m.result === 'draw' ? 'still drew' : 'lost'}.`}</p></>;
}

function Score({ report }: SlideProps) {
  const p = report.performance;
  const known = (value: number | null, unit = '%') => (value === null ? '?' : `${Math.round(value)}${unit}`);
  return (
    <div className="wrapped-score">
      <div>
        <p>All together, you score</p>
        <h2 className="wrapped-huge num">{p.score}</h2>
        <p className="wrapped-lead">{`out of 100. ${p.title}, grade ${p.grade}`}</p>
        <ul>{p.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
      </div>
      <div>
        <dl className="num">
          {[p.white, p.black].map((s) => <div key={s.color}><dt>{`Accuracy with ${s.label}`}</dt><dd>{known(s.accuracy)}</dd></div>)}
          <div><dt>Best moves found</dt><dd>{known(p.bestMoveRate)}</dd></div>
          <div><dt>Playing strength</dt><dd>{known(p.estElo, '')}</dd></div>
          <div><dt>Games checked</dt><dd>{`${p.analyzedGames} of ${report.gameCount}`}</dd></div>
        </dl>
        <details>
          <summary>How is this worked out?</summary>
          <p>{p.summary}</p>
          <ul>{p.components.map((c) => <li key={c.key}>{`${c.label}: ${c.points.toFixed(1)} of ${c.weightPct} points (${c.value})`}</li>)}</ul>
          <ul>{p.methodology.map((line) => <li key={line}>{line}</li>)}</ul>
        </details>
      </div>
    </div>
  );
}

export const SLIDES = [
  { color: 'gold', Slide: Cover }, { color: 'red', Slide: Personality }, { color: 'purple', Slide: Identity }, { color: 'green', Slide: Comeback },
  { color: 'blue', Slide: Upset }, { color: 'dark', Slide: Nemesis }, { color: 'pink', Slide: Mistake }, { color: 'gold', Slide: Score },
] as const;
