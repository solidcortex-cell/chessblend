import { useMemo, useState } from 'react';
import { hrefFor } from '../../../app/routes';
import { formatDate } from '../../../lib/chess';
import { TIME_LABEL, colorName, plural } from '../../../lib/labels';
import type { RivalRow } from '../../../lib/scout';
import { Button, Empty, Face, ScoreStrip, Segmented } from '../../../components/ui';
import type { Report } from '../useReport';

const FIRST = 10;
type Order = 'frequent' | 'toughest' | 'all';
const RESULT = { win: ['Won', 'good'], loss: ['Lost', 'bad'], draw: ['Drew', 'muted'] } as const;

export function Rivals({ report }: { report: Report }) {
  const { rivals } = report.scout;
  const [order, setOrder] = useState<Order>(rivals.frequent.length ? 'frequent' : 'all');
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const found = useMemo(() => {
    const text = query.trim().toLowerCase();
    return text ? rivals.all.filter((r) => r.opponent.toLowerCase().includes(text)) : rivals[order];
  }, [rivals, order, query]);
  if (!rivals.all.length) return <Empty title="No named opponents"><p>These games don’t say who the opponents were.</p></Empty>;
  const rival = rivals.all.find((r) => r.key === picked) ?? found[0] ?? rivals.all[0];
  return (
    <div className="section rivals">
      <section>
        <div className="stack">
          <Segmented label="Show rivals" value={order} onChange={setOrder} options={[{ value: 'frequent', label: 'Most played' }, { value: 'toughest', label: 'Toughest' }, { value: 'all', label: 'Everyone' }]} />
          <input className="input" type="search" placeholder="Find an opponent" aria-label="Find an opponent" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {!found.length && <p className="muted rivals-none">{query ? 'No opponent has that name.' : 'Nobody has faced them twice yet.'}</p>}
        <ul className="rivals-list">
          {(all ? found : found.slice(0, FIRST)).map((r) => (
            <li key={r.key}>
              <button type="button" aria-pressed={r.key === rival.key} onClick={() => setPicked(r.key)}>
                <Face name={r.opponent} size={48} /><span>{r.opponent}</span><span className="muted small num">{plural(r.games, 'game')}</span><strong className="num">{Math.round(r.scorePct)}%</strong>
              </button>
            </li>
          ))}
        </ul>
        {found.length > FIRST && <Button look="bare" size="small" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${found.length}`}</Button>}
      </section>
      <Detail rival={rival} report={report} />
    </div>
  );
}

function Detail({ rival, report }: { rival: RivalRow; report: Report }) {
  const games = useMemo(() => {
    const ids = new Set(rival.gameRecordIds);
    return report.account.games.filter((g) => ids.has(g.recordId)).sort((a, b) => (b.date || 0) - (a.date || 0));
  }, [rival, report.account]);
  return (
    <section>
      <h2>{`Against ${rival.opponent}`}</h2>
      <p className="num">{`${rival.wins} won, ${rival.draws} drawn, ${rival.losses} lost${rival.firstDate ? `, since ${formatDate(rival.firstDate)}` : ''}`}</p>
      <div className="rivals-strip"><ScoreStrip wins={rival.wins} draws={rival.draws} losses={rival.losses} /></div>
      {rival.openings.length > 0 && <p className="muted">Usually {rival.openings.slice(0, 3).map((o) => `${o.name} (${Math.round(o.scorePct)}% from ${o.games})`).join(', ')}.</p>}
      <ul className="rivals-games">
        {games.map((g) => {
          const [word, tone] = RESULT[g.result];
          return (
            <li key={g.recordId}>
              <a href={hrefFor({ page: 'study', gameId: g.recordId })}>
                <strong className={tone}>{word}</strong>
                <span>{g.opening || 'Unknown opening'}<span className="muted small">{colorName(g.playerColor)}, {TIME_LABEL[g.timeClass].toLowerCase()}{g.date ? `, ${formatDate(g.date)}` : ''}</span></span>
                <span className="link">Look back</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
