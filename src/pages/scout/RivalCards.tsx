import { Play } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import { formatDate } from '../../lib/chess';
import type { RivalRow } from '../../lib/scout';
import { Avatar, Button, ResultPill } from '../../components/ui';
import { TC_LABEL } from './scoutShared';

export function RivalMiniCard({ rival, active, onSelect }: { rival: RivalRow; active: boolean; onSelect: () => void }) {
  return (
    <button type="button" className={`rival-mini ${active ? 'is-active' : ''}`} onClick={onSelect}>
      <Avatar name={rival.opponent} size={32} />
      <div className="rival-mini-main">
        <strong>{rival.opponent}</strong>
        <span>{rival.games} games · {rival.wins}W {rival.draws}D {rival.losses}L</span>
      </div>
      <div className={`rival-score ${rival.scorePct >= 60 ? 'good-text' : rival.scorePct <= 35 ? 'bad-text' : ''}`}>{rival.scorePct.toFixed(0)}%</div>
    </button>
  );
}

export function RivalDetail({
  rival,
  accountId,
  onReplay,
}: {
  rival: RivalRow | null;
  accountId: string;
  onReplay: (recordId: string) => void;
}) {
  const { accounts } = useApp();
  const account = accounts.find((a) => a.id === accountId);
  if (!rival || !account) {
    return <p className="muted-note">Select a rival to see the head-to-head record, opening breakdown and game replays.</p>;
  }
  const games = account.games.filter((g) => rival.gameRecordIds.includes(g.recordId)).sort((a, b) => (b.date || 0) - (a.date || 0));
  return (
    <div className="rival-detail">
      <div className="rival-detail-head">
        <Avatar name={rival.opponent} size={46} />
        <div>
          <h3>{rival.opponent}</h3>
          <p>
            Head-to-head {rival.wins}W {rival.draws}D {rival.losses}L · score {rival.scorePct.toFixed(0)}% · n={rival.games}
            {rival.firstDate && rival.lastDate ? ` · ${formatDate(rival.firstDate)} → ${formatDate(rival.lastDate)}` : ''}
          </p>
        </div>
        <div className="rival-detail-score">{rival.scorePct.toFixed(0)}%</div>
      </div>
      {rival.games < 5 && (
        <p className="rival-sample-note">Only {rival.games} game{rival.games === 1 ? '' : 's'} against this opponent. Treat the record as a lead, not a pattern.</p>
      )}
      <div className="rival-openings">
        <h4>Opening breakdown vs {rival.opponent}</h4>
        {rival.openings.length ? (
          <div className="rival-opening-list">
            {rival.openings.map((o) => (
              <div key={o.name} className="rival-opening-row">
                <span>{o.name}</span>
                <div className="rival-opening-bar"><i style={{ width: `${o.scorePct}%` }} /></div>
                <strong>{o.scorePct.toFixed(0)}%</strong>
                <small>{o.games} game{o.games === 1 ? '' : 's'}</small>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted-note">No opening data.</p>
        )}
      </div>
      <div className="rival-games">
        <h4>Games ({games.length})</h4>
        <div className="rival-games-list">
          {games.map((g) => (
            <div className="rival-game-row" key={g.recordId}>
              <span className="rival-game-date">{formatDate(g.date || 0)}</span>
              <span className="rival-game-color">{g.playerColor === 'w' ? 'White' : 'Black'}</span>
              <ResultPill result={g.result} />
              <span className="rival-game-opening">{g.opening || 'Unclassified'}</span>
              <span className="rival-game-tc">{g.timeControl || TC_LABEL[g.timeClass]}</span>
              <Button variant="secondary" size="sm" onClick={() => onReplay(g.recordId)}>
                <Play size={13} /> Replay
              </Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
