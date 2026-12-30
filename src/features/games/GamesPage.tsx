import { useMemo, useState, type ReactNode } from 'react';
import { go } from '../../app/router';
import { hrefFor } from '../../app/routes';
import { isPlayersTurn, type ActiveGame } from '../../lib/activeGames';
import { countResults } from '../../lib/accounts';
import type { HistoryGame } from '../../lib/gameHistory';
import { filterActiveGames, filterHistoryGames, type ResultFilter, type TurnFilter } from '../../lib/listFilters';
import { plural, timeAgo } from '../../lib/labels';
import { TrashIcon } from '../../components/icons';
import { Button, Empty, IconButton, MixFace, ScoreStrip } from '../../components/ui';
import { useApp } from '../../state/AppContext';
import { opponentPeople, type Opponent } from '../game/opponent';
import { startSession } from '../game/session';
import './games.css';

const RESULT = { win: ['Won', 'good'], loss: ['Lost', 'bad'], draw: ['Drew', 'muted'] } as const;

function Row({ opponent, name, detail, status, onDelete, children }: { opponent: Opponent; name: string; detail: string; status: ReactNode; onDelete: () => void; children: ReactNode }) {
  const { accounts } = useApp();
  const [asking, setAsking] = useState(false);
  const people = useMemo(() => opponentPeople(opponent, accounts), [opponent, accounts]);
  return (
    <li className="game-row">
      <MixFace people={people} size={80} />
      <div className="game-row-who"><strong>{name}</strong><span className="muted small">{detail}</span></div>
      <div className="game-row-status">{status}</div>
      <div className="row game-row-do">
        {asking ? (
          <><Button look="danger" size="small" onClick={onDelete}>Delete</Button><Button size="small" onClick={() => setAsking(false)}>Keep</Button></>
        ) : (
          <>{children}<IconButton label={`Delete the game with ${name}`} onClick={() => setAsking(true)}><TrashIcon /></IconButton></>
        )}
      </div>
    </li>
  );
}

const fromActive = (g: ActiveGame): Opponent => ({ legendId: g.legendId, savedBotId: g.selectedBotId, name: g.activeBotName, config: g.config });
const fromHistory = (g: HistoryGame): Opponent => ({ legendId: g.legendId, savedBotId: g.selectedBotId, name: g.botName, config: g.botConfig });
const moveCount = (g: { moves: unknown[] }) => plural(Math.ceil(g.moves.length / 2), 'move');

type Show = 'all' | 'yours' | 'theirs' | 'won' | 'drew' | 'lost';
/** One choice covers both lists. A list without a filter is hidden. */
const SHOW: Record<Show, { label: string; turn?: TurnFilter; result?: ResultFilter }> = {
  all: { label: 'Every game', turn: 'all', result: 'all' },
  yours: { label: 'Your move', turn: 'you' },
  theirs: { label: 'Their move', turn: 'bot' },
  won: { label: 'Games you won', result: 'win' },
  drew: { label: 'Games you drew', result: 'draw' },
  lost: { label: 'Games you lost', result: 'loss' },
};
const ENOUGH_TO_FILTER = 5;

export default function GamesPage() {
  const { activeGames, historyGames, removeActiveGame, removeHistoryGame } = useApp();
  const open = useMemo(() => [...activeGames].sort((a, b) => b.updatedAt - a.updatedAt), [activeGames]);
  const finished = useMemo(() => [...historyGames].sort((a, b) => b.playedAt - a.playedAt), [historyGames]);
  const score = countResults(finished);
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<Show>('all');
  const { turn, result } = SHOW[show];
  const openShown = useMemo(() => (turn ? filterActiveGames(open, query, turn) : []), [open, query, turn]);
  const finishedShown = useMemo(() => (result ? filterHistoryGames(finished, query, result) : []), [finished, query, result]);

  if (!open.length && !finished.length) {
    return (
      <div className="page">
        <h1>Your games</h1>
        <Empty title="Nothing here yet">
          <p>Every game you play is kept here, so you can stop in the middle and come back.</p>
          <Button look="main" onClick={() => go({ page: 'home' })}>Pick an opponent</Button>
        </Empty>
      </div>
    );
  }

  const again = (g: HistoryGame) => go({ page: 'game', id: startSession(fromHistory(g), g.playerColor, g.difficulty).id });
  return (
    <div className="page">
      <h1>Your games</h1>
      {open.length + finished.length > ENOUGH_TO_FILTER && (
        <div className="find">
          <input className="input" type="search" placeholder="Find by opponent, move or ending" aria-label="Find a game" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select className="input" aria-label="Which games to show" value={show} onChange={(e) => setShow(e.target.value as Show)}>{Object.entries(SHOW).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}</select>
        </div>
      )}
      {openShown.length + finishedShown.length === 0 && <p className="section">No game fits that. <button type="button" className="link" onClick={() => { setQuery(''); setShow('all'); }}>Show every game</button></p>}
      {openShown.length > 0 && (
        <section className="section">
          <h2>Still playing</h2>
          <ul>
            {openShown.map((g) => (
              <Row key={g.id} opponent={fromActive(g)} name={g.botName} detail={`${moveCount(g)}, ${timeAgo(g.updatedAt)}`} status={isPlayersTurn(g) ? <strong>Your move</strong> : <span className="muted">Their move</span>} onDelete={() => removeActiveGame(g.id)}>
                <a className="btn btn-main btn-small" href={hrefFor({ page: 'game', id: g.id })}>Continue</a>
              </Row>
            ))}
          </ul>
        </section>
      )}
      {finishedShown.length > 0 && (
        <section className="section">
          <div className="games-score">
            <h2>Finished</h2>
            <p className="num">{`${score.wins} won, ${score.draws} drawn, ${score.losses} lost`}</p>
            <ScoreStrip {...score} />
          </div>
          <ul>
            {finishedShown.map((g) => {
              const [word, tone] = RESULT[g.result];
              return (
                <Row key={g.id} opponent={fromHistory(g)} name={g.botName} detail={`${moveCount(g)}, ${timeAgo(g.playedAt)}`} status={<><strong className={tone}>{word}</strong> <span className="muted small">{g.reason}</span></>} onDelete={() => removeHistoryGame(g.id)}>
                  {g.moves.length > 0 && <a className="btn btn-soft btn-small" href={hrefFor({ page: 'study', gameId: g.id })}>Look back</a>}
                  <Button size="small" onClick={() => again(g)}>Play again</Button>
                </Row>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
