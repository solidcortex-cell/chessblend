import { useState } from 'react';
import { plural } from '../../../lib/labels';
import type { OpeningRow } from '../../../lib/scout';
import { Ask, Button } from '../../../components/ui';
import { ScoredList } from '../parts';
import type { Report } from '../useReport';

const FIRST = 7;

function Side({ title, rows }: { title: string; rows: OpeningRow[] }) {
  const [all, setAll] = useState(false);
  return (
    <section>
      <h2>{title}</h2>
      {rows.length === 0 && <p className="muted">No games with this colour.</p>}
      <ScoredList rows={(all ? rows : rows.slice(0, FIRST)).map((r) => ({ ...r, name: r.variation || r.family, note: r.variation && r.variation !== r.family ? r.family : undefined }))} />
      {rows.length > FIRST && <Button look="bare" size="small" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</Button>}
    </section>
  );
}

export function Openings({ report }: { report: Report }) {
  const { openings, sample } = report.scout;
  const side = (color: 'w' | 'b') => (color === 'w' ? 'as White' : 'as Black');
  return (
    <>
      <div className="section two is-top">
        <Side title="With White" rows={openings.variations.filter((r) => r.color === 'w')} />
        <Side title="With Black" rows={openings.variations.filter((r) => r.color === 'b')} />
      </div>
      <p className="muted small">The percentage is their score: a win counts 1, a draw a half.</p>
      <section className="section">
        <h2>More questions</h2>
        <Ask question="Which replies trouble them most?">
          {openings.counters.length ? <ScoredList rows={openings.counters.map((c) => ({ ...c, key: `${c.color}${c.family}${c.reply}`, name: `${c.reply} against the ${c.family}`, note: `They are ${c.color === 'w' ? 'White' : 'Black'}` }))} /> : <p>No reply has come up three times yet.</p>}
        </Ask>
        <Ask question="Which openings do they set traps with?">
          {sample.analyzedGames === 0 ? <p>This needs the engine to check some games first.</p> : openings.traps.length ? (
            <ScoredList rows={openings.traps.map((t) => ({ ...t, key: `${t.eco}${t.name}`, losses: 0, note: `Opponents blundered early ${plural(t.blunders, 'time')}` }))} />
          ) : <p>No opponent has blundered in the first eight moves and gone on to lose or draw.</p>}
        </Ask>
        <Ask question="Which gambits do they play?">{openings.gambits.length ? <ScoredList rows={openings.gambits.map((g) => ({ ...g, note: side(g.color) }))} /> : <p>None in these games.</p>}</Ask>
        <Ask question="What do they play overall?"><ScoredList rows={openings.families.map((f) => ({ ...f, name: f.family, note: `${side(f.color)}, ${Math.round((f.games / sample.games) * 100)}% of games` }))} /></Ask>
      </section>
    </>
  );
}
