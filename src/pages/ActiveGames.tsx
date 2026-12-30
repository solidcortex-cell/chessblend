import { useMemo, useState } from 'react';
import { History, Play as PlayIcon, Swords, Trash2 } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { NavOptions, PageId } from '../nav';
import { getLegend } from '../data/legends';
import { legendPortrait } from '../lib/legendPortraits';
import { isPlayersTurn, turnColorLabel, turnLabel, type ActiveGame } from '../lib/activeGames';
import { Avatar, Badge, Button, Card, EmptyState } from '../components/ui';
import { FilterBar, FilterSearch, FilterSelect } from '../components/Filters';
import { filterActiveGames, type TurnFilter } from '../lib/listFilters';

function timeAgo(ts: number): string {
  const seconds = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function ActiveGameRow({
  game,
  confirming,
  onOpen,
  onAskDiscard,
  onCancelDiscard,
  onDiscard,
}: {
  game: ActiveGame;
  confirming: boolean;
  onOpen: () => void;
  onAskDiscard: () => void;
  onCancelDiscard: () => void;
  onDiscard: () => void;
}) {
  const isSelfPlay = game.selfPlay === true;
  const legend = isSelfPlay ? null : getLegend(game.legendId);
  const activeBlendLegend = game.config.legends?.find((l) => l.percent > 0);
  const blendLegend = legend || isSelfPlay ? null : getLegend(activeBlendLegend?.legendId);
  const portrait = legendPortrait(legend?.id ?? blendLegend?.id);
  const accent = legend?.accent ?? blendLegend?.accent;
  const yourTurn = !isSelfPlay && isPlayersTurn(game);
  const last = game.moves[game.moves.length - 1];
  const moveCount = Math.ceil(game.moves.length / 2);

  return (
    <div className="active-game-row">
      <button
        type="button"
        className="active-game-main"
        onClick={onOpen}
        title="Open this board and continue the game"
      >
        <Avatar name={game.botName} size={44} tone={accent} image={portrait} />
        <span className="active-game-info">
          <span className="active-game-name">
            <strong>{game.botName}</strong>
            {!isSelfPlay && <Badge tone="neutral">You: {game.playerColor === 'w' ? 'White' : 'Black'}</Badge>}
            {legend && <Badge tone="green">Legend bot</Badge>}
            {isSelfPlay && <Badge tone="neutral">Self-play</Badge>}
          </span>
          <span className="active-game-meta">
            {moveCount ? `${moveCount} move${moveCount === 1 ? '' : 's'}` : 'No moves yet'} ·{' '}
            {last ? `last move ${last.san}` : 'White starts'} · saved {timeAgo(game.updatedAt)}
          </span>
        </span>
        <span
          className={`active-game-turn ${isSelfPlay ? 'is-self' : yourTurn ? 'is-you' : 'is-bot'}`}
          title={`${turnColorLabel(game.turn)}`}
        >
          <i aria-hidden="true" /> {turnLabel(game)}
        </span>
        <span className="active-game-cta">
          <PlayIcon size={15} /> Continue
        </span>
      </button>
      {confirming ? (
        <span className="active-game-confirm">
          <Button variant="danger" size="sm" onClick={onDiscard}>Discard</Button>
          <Button variant="ghost" size="sm" onClick={onCancelDiscard}>Keep</Button>
        </span>
      ) : (
        <button
          type="button"
          className="icon-btn active-game-discard"
          onClick={onAskDiscard}
          aria-label={isSelfPlay ? 'Discard this game' : `Discard game against ${game.botName}`}
          title="Discard this game"
        >
          <Trash2 size={15} />
        </button>
      )}
    </div>
  );
}

export function ActiveGames({ onNavigate }: { onNavigate: (page: PageId, opts?: NavOptions) => void }) {
  const { activeGames, removeActiveGame } = useApp();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [turnFilter, setTurnFilter] = useState<TurnFilter>('all');
  const games = useMemo(() => [...activeGames].sort((a, b) => b.updatedAt - a.updatedAt), [activeGames]);
  const visibleGames = useMemo(() => filterActiveGames(games, query, turnFilter), [games, query, turnFilter]);
  const hasFilters = query.trim() !== '' || turnFilter !== 'all';
  const clearFilters = () => {
    setQuery('');
    setTurnFilter('all');
  };

  return (
    <div className="page page-games">
      <div className="page-header">
        <div>
          <div className="eyebrow">Active games</div>
          <h1 className="page-title">Continue a game</h1>
          <p className="page-subtitle">
            Every game that has not ended is saved here, even after you leave the Play page or reload. Click a game to
            open its board and play on. The label on the right shows whose turn it is.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone={games.length ? 'green' : 'neutral'}>
            <Swords size={13} /> {games.length} ongoing
          </Badge>
          <Button variant="primary" size="sm" onClick={() => onNavigate('play')}>
            <PlayIcon size={15} /> New game
          </Button>
        </div>
      </div>

      {games.length === 0 ? (
        <Card>
          <EmptyState
            icon={<History size={22} />}
            title="No active games"
            action={
              <Button variant="primary" onClick={() => onNavigate('play')}>
                <PlayIcon size={16} /> New Game
              </Button>
            }
          >
            Start a game on the Play page. It stays here until it ends, so you can leave and come back to the same
            board.
          </EmptyState>
        </Card>
      ) : (
        <>
          <FilterBar
            count={`${visibleGames.length} of ${games.length} games`}
            onReset={hasFilters ? clearFilters : undefined}
          >
            <FilterSearch
              value={query}
              onChange={setQuery}
              placeholder="Search by bot name or last move…"
              ariaLabel="Search active games"
            />
            <FilterSelect
              value={turnFilter}
              onChange={(value) => setTurnFilter(value as TurnFilter)}
              options={[
                { value: 'all', label: 'All turns' },
                { value: 'you', label: 'Your turn' },
                { value: 'bot', label: "Bot's turn" },
              ]}
              ariaLabel="Filter by turn"
            />
          </FilterBar>
          {visibleGames.length === 0 ? (
            <div className="filter-empty">No active games match these filters.</div>
          ) : (
            <div className="active-games-list">
              {visibleGames.map((game) => (
                <ActiveGameRow
                  key={game.id}
                  game={game}
                  confirming={confirmId === game.id}
                  onOpen={() => onNavigate('play', { gameId: game.id })}
                  onAskDiscard={() => setConfirmId(game.id)}
                  onCancelDiscard={() => setConfirmId(null)}
                  onDiscard={() => {
                    setConfirmId(null);
                    removeActiveGame(game.id);
                  }}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
