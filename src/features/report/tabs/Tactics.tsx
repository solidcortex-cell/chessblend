import { hrefFor } from '../../../app/routes';
import { formatDate } from '../../../lib/chess';
import { plural } from '../../../lib/labels';
import { Ask } from '../../../components/ui';
import { Facts, Insights } from '../parts';
import type { Report } from '../useReport';

export function Tactics({ report }: { report: Report }) {
  const { tactics, sample } = report.scout;
  const { analysis } = tactics;
  const rate = (value: number | null) => (value === null ? 'Not known yet' : `${(value * 100).toFixed(1)}%`);
  const per = (n: number) => (tactics.playerMoves ? `${((n / tactics.playerMoves) * 100).toFixed(1)} in every 100 moves` : undefined);
  const checked = analysis.moves > 0;
  return (
    <>
      <section className="section">
        <h2>Brilliant moves</h2>
        {analysis.brilliantExamples.length > 0 ? (
          <ul className="brilliants">
            {analysis.brilliantExamples.map((b) => (
              <li key={`${b.gameRecordId}${b.ply}`}>
                <a href={hrefFor({ page: 'study', gameId: b.gameRecordId, ply: b.ply + 1 })}>
                  <strong>{b.san}<b>!!</b></strong>
                  <span>{`Against ${b.opponent || 'an unknown player'}`}<span className="muted small">{`Move ${b.moveNumber}, ${b.opening}, ${formatDate(b.date || 0)}`}</span></span>
                  <span className="link">Watch it</span>
                </a>
              </li>
            ))}
          </ul>
        ) : <p className="muted">{checked ? 'None in the games checked so far. A brilliant move gives up material and is still among the best.' : 'This needs the engine to check some games first.'}</p>}
      </section>
      {checked && (
        <div className="section two is-top">
          <section>
            <h2>Accuracy</h2>
            <Facts items={[
              { label: 'Accurate moves', value: `${analysis.accuracy.toFixed(0)}%`, note: `Losing ${(analysis.acpl / 100).toFixed(2)} pawns a move` },
              { label: 'Found the best move', value: rate(analysis.bestMoveRate) },
              { label: 'Small slips', value: rate(analysis.inaccuracyRate) },
              { label: 'Mistakes', value: rate(analysis.mistakeRate) },
              { label: 'Blunders', value: rate(analysis.blunderRate) },
              { label: 'Checkmates missed', value: analysis.missedMates },
              { label: 'Sacrifices', value: analysis.sacrificeMoves },
            ]} />
          </section>
          <section>
            <h2>In tactics</h2>
            <Insights items={[...tactics.strengths, ...tactics.weaknesses]} empty="Nothing stands out yet." />
          </section>
        </div>
      )}
      <section className="section">
        <h2>More questions</h2>
        <Ask question="Which tactics do they use?">
          <Facts items={[
            { label: 'Forks', value: tactics.forks, note: per(tactics.forks) },
            { label: 'Pins', value: tactics.pins, note: per(tactics.pins) },
            { label: 'Skewers', value: tactics.skewers, note: per(tactics.skewers) },
            { label: 'Captures', value: tactics.captures, note: per(tactics.captures) },
            { label: 'Checks', value: tactics.checks, note: per(tactics.checks) },
            { label: 'Promotions', value: tactics.promotions },
            { label: 'Early queen moves', value: tactics.earlyQueenMoves },
            { label: 'Pawns pushed deep', value: tactics.advancedPawnMoves },
            { label: 'Games where they castled', value: `${tactics.gamesWithCastle} of ${sample.games}`, note: `${tactics.castlesKingside} short, ${tactics.castlesQueenside} long` },
          ]} />
        </Ask>
        <Ask question="How do they checkmate people?">
          {tactics.matingPatterns.length ? <Facts items={tactics.matingPatterns.map((m) => ({ label: m.name, value: plural(m.count, 'time') }))} /> : <p>No checkmates in these games.</p>}
        </Ask>
      </section>
    </>
  );
}
