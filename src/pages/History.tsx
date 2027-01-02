import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Clock,
  History as HistoryIcon,
  Play as PlayIcon,
  RotateCcw,
  ScanSearch,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import type { BlendConfig, PlayerAccount } from '../types';
import { useApp } from '../state/AppContext';
import type { NavOptions, PageId } from '../nav';
import { getLegend } from '../data/legends';
import { legendPortrait } from '../lib/legendPortraits';
import { formatDate } from '../lib/chess';
import { loadBuilderConfig } from '../lib/blendStorage';
import type { HistoryGame } from '../lib/gameHistory';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState } from '../components/ui';
import { FilterBar, FilterSearch, FilterSelect } from '../components/Filters';
import { filterHistoryGames, filterSavedBots, type ResultFilter } from '../lib/listFilters';
import { DeepReviewModal } from '../components/DeepReviewModal';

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

function movePairs(game: HistoryGame): string[] {
  const pairs: string[] = [];
  for (let i = 0; i < game.moves.length; i += 2) {
    const white = game.moves[i]?.san ?? '';
    const black = game.moves[i + 1]?.san ?? '';
    pairs.push(`${Math.floor(i / 2) + 1}. ${white}${black ? ` ${black}` : ''}`);
  }
  return pairs;
}

function blendMembers(config: BlendConfig, accounts: PlayerAccount[]): { name: string; percent: number }[] {
  const raw: { name: string; value: number }[] = [];
  for (const entry of config.accounts ?? []) {
    const account = accounts.find((a) => a.id === entry.accountId);
    if (account) raw.push({ name: account.displayName, value: entry.percent });
  }
  for (const entry of config.legends ?? []) {
    const legend = getLegend(entry.legendId);
    if (legend) raw.push({ name: legend.name, value: entry.percent });
  }
  const total = raw.reduce((sum, item) => sum + item.value, 0);
  return raw
    .filter((item) => item.value > 0)
    .map((item) => ({ name: item.name, percent: total > 0 ? (item.value / total) * 100 : 0 }))
    .sort((a, b) => b.percent - a.percent);
}

function tileForGame(game: HistoryGame): { image?: string; accent?: string } {
  if (game.selfPlay) return {};
  if (game.arena) {
    const legend = getLegend(game.arenaWhite?.legendId ?? game.arenaBlack?.legendId ?? null);
    return legend ? { image: legendPortrait(legend.id), accent: legend.accent } : {};
  }
  const legend = getLegend(game.legendId);
  if (legend) return { image: legendPortrait(legend.id), accent: legend.accent };
  const blendLegend = game.botConfig.legends?.find((l) => l.percent > 0);
  const blend = getLegend(blendLegend?.legendId);
  return { image: legendPortrait(blend?.id), accent: blend?.accent };
}

function resultTone(game: HistoryGame): 'green' | 'red' | 'amber' | 'neutral' {
  if (game.selfPlay || game.arena || game.spectator) return 'neutral';
  return game.result === 'win' ? 'green' : game.result === 'loss' ? 'red' : 'amber';
}

export function HistoryPage({ onNavigate }: { onNavigate: (page: PageId, opts?: NavOptions) => void }) {
  const { historyGames, bots, accounts, removeHistoryGame, removeBot } = useApp();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deepReviewGame, setDeepReviewGame] = useState<HistoryGame | null>(null);
  const [gameQuery, setGameQuery] = useState('');
  const [resultFilter, setResultFilter] = useState<ResultFilter>('all');
  const [botQuery, setBotQuery] = useState('');
  const games = useMemo(() => [...historyGames].sort((a, b) => b.playedAt - a.playedAt), [historyGames]);
  const visibleGames = useMemo(
    () => filterHistoryGames(games, gameQuery, resultFilter),
    [games, gameQuery, resultFilter],
  );
  const visibleBots = useMemo(() => filterSavedBots(bots, botQuery), [bots, botQuery]);
  const hasGameFilters = gameQuery.trim() !== '' || resultFilter !== 'all';
  const hasBotFilter = botQuery.trim() !== '';
  const clearGameFilters = () => {
    setGameQuery('');
    setResultFilter('all');
  };
  const userGames = games.filter((g) => !g.arena && !g.spectator);
  const arenaCount = games.filter((g) => g.arena).length;
  const hostedCount = games.filter((g) => g.spectator).length;
  const wins = userGames.filter((g) => g.result === 'win').length;
  const draws = userGames.filter((g) => g.result === 'draw').length;
  const losses = userGames.filter((g) => g.result === 'loss').length;
  const currentConfig = useMemo(() => loadBuilderConfig(accounts), [accounts]);
  const currentName = currentConfig.name?.trim() ?? '';
  const currentMembers = useMemo(() => blendMembers(currentConfig, accounts), [currentConfig, accounts]);

  const openInAnalysis = (game: HistoryGame) => {
    onNavigate('board', { historyGameId: game.id });
  };

  const playAgain = (game: HistoryGame) => {
    if (game.selfPlay) {
      onNavigate('play', { selfPlay: true, playAs: game.playerColor });
      return;
    }
    if (game.legendId) {
      onNavigate('play', { legendId: game.legendId, playAs: game.playerColor });
      return;
    }
    if (game.selectedBotId && bots.some((b) => b.id === game.selectedBotId)) {
      onNavigate('play', { botId: game.selectedBotId, playAs: game.playerColor });
      return;
    }
    onNavigate('play', { blend: true, playAs: game.playerColor });
  };

  return (
    <div className="page page-history">
      <div className="page-header">
        <div>
          <div className="eyebrow">History</div>
          <h1 className="page-title">Your games and blends</h1>
          <p className="page-subtitle">
            Look back at finished games against bots, online friend matches, custom bot challenges, AI vs AI matches and the custom blends saved on this device.
          </p>
        </div>
        <div className="page-actions">
          <Badge tone={games.length ? 'green' : 'neutral'}>
            <HistoryIcon size={13} /> {games.length} {games.length === 1 ? 'finished game' : 'finished games'}
          </Badge>
          <Badge tone={bots.length ? 'green' : 'neutral'}>
            <Users size={13} /> {bots.length} {bots.length === 1 ? 'saved blend' : 'saved blends'}
          </Badge>
          <Button variant="primary" size="sm" onClick={() => onNavigate('play')}>
            <PlayIcon size={15} /> New game
          </Button>
        </div>
      </div>

      <div className="history-layout">
        <Card className="history-games-card">
          <CardHeader
            icon={<HistoryIcon size={18} />}
            title="Past games"
            subtitle={
              games.length ? (
                <>
                  {wins} {wins === 1 ? 'win' : 'wins'} · {draws} {draws === 1 ? 'draw' : 'draws'} · {losses}{' '}
                  {losses === 1 ? 'loss' : 'losses'}
                  {arenaCount ? <> · {arenaCount} AI vs AI</> : null}
                  {hostedCount ? <> · {hostedCount} hosted</> : null}
                </>
              ) : (
                'Finished games against bots, online matches and AI vs AI games will appear here.'
              )
            }
          />
          {games.length === 0 ? (
            <EmptyState
              icon={<HistoryIcon size={22} />}
              title="No finished games yet"
              action={
                <Button variant="primary" onClick={() => onNavigate('play')}>
                  <PlayIcon size={16} /> New Game
                </Button>
              }
            >
              Finish a game on the Play page, a Multiplayer link game or an AI vs AI match. Its result and move list will stay here for later.
            </EmptyState>
          ) : (
            <>
              <FilterBar
                count={`${visibleGames.length} of ${games.length} games`}
                onReset={hasGameFilters ? clearGameFilters : undefined}
              >
                <FilterSearch
                  value={gameQuery}
                  onChange={setGameQuery}
                  placeholder="Search opponent, result or moves…"
                  ariaLabel="Search past games"
                />
                <FilterSelect
                  value={resultFilter}
                  onChange={(value) => setResultFilter(value as ResultFilter)}
                  options={[
                    { value: 'all', label: 'All results' },
                    { value: 'win', label: 'Wins' },
                    { value: 'draw', label: 'Draws' },
                    { value: 'loss', label: 'Losses' },
                    { value: 'arena', label: 'AI vs AI' },
                  ]}
                  ariaLabel="Filter by result"
                />
              </FilterBar>
              {visibleGames.length === 0 ? (
                <div className="filter-empty">No games match these filters.</div>
              ) : (
            <div className="history-game-list">
              {visibleGames.map((game) => {
                const expanded = expandedId === game.id;
                const tile = tileForGame(game);
                const moveCount = Math.ceil(game.moves.length / 2);
                const pairs = expanded ? movePairs(game) : [];
                return (
                  <div className="history-game-row" key={game.id}>
                    <div className="history-game-head">
                      <button
                        type="button"
                        className="history-game-open"
                        onClick={() => openInAnalysis(game)}
                        title="Open this game in Analysis"
                        aria-label={`Open ${game.arena ? 'AI vs AI game' : game.selfPlay ? 'self-play game' : game.online === 'friend' ? 'friend match' : `game against ${game.botName}`} from ${formatDate(game.playedAt)} in Analysis`}
                      >
                        <Avatar name={game.botName} size={42} tone={tile.accent} image={tile.image} />
                        <div className="history-game-info">
                          <div className="history-game-name">
                            <strong>{game.botName}</strong>
                            <Badge tone={resultTone(game)}>{game.title}</Badge>
                            {game.arena && <Badge tone="blue">AI vs AI</Badge>}
                            {game.online === 'friend' && <Badge tone="blue">Friend match</Badge>}
                            {game.online === 'bot' && <Badge tone="purple">Bot challenge</Badge>}
                            {game.spectator && <Badge tone="neutral">Hosted</Badge>}
                            {!game.arena && game.legendId && <Badge tone="neutral">Legend bot</Badge>}
                            {game.selfPlay && <Badge tone="neutral">Self-play</Badge>}
                          </div>
                          <span className="history-game-meta">
                            {game.arena
                              ? game.arenaWhite && game.arenaBlack
                                ? `White: ${game.arenaWhite.name} · Black: ${game.arenaBlack.name}`
                                : 'Bot vs bot'
                              : game.selfPlay
                                ? 'Two-player local'
                                : `${game.spectator ? 'Your friend' : 'You'}: ${game.playerColor === 'w' ? 'White' : 'Black'}`}{' '}
                            · {moveCount ? `${moveCount} move${moveCount === 1 ? '' : 's'}` : 'No moves'} · {game.reason} ·{' '}
                            {formatDate(game.playedAt)} ({timeAgo(game.playedAt)})
                          </span>
                        </div>
                        <ArrowUpRight size={16} className="history-game-open-icon" aria-hidden="true" />
                      </button>
                      <div className="history-game-actions">
                        {game.arena && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => openInAnalysis(game)}
                            title="Open this AI vs AI game in Analysis to review the moves"
                          >
                            <ScanSearch size={14} /> Review
                          </Button>
                        )}
                        {!game.arena && !game.spectator && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setDeepReviewGame(game)}
                            title="Review the opening, middlegame and endgame with Elo ratings, mistakes, improvements and strong points"
                          >
                            <ScanSearch size={14} /> Deep Review
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setExpandedId(expanded ? null : game.id)}
                          aria-expanded={expanded}
                        >
                          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Moves
                        </Button>
                        {!game.arena && (
                          game.online ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => onNavigate('multiplayer')}
                              title="Create a new link for another online game"
                            >
                              <Share2 size={13} /> New link
                            </Button>
                          ) : (
                            <Button variant="secondary" size="sm" onClick={() => playAgain(game)}>
                              <RotateCcw size={13} /> Play again
                            </Button>
                          )
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => removeHistoryGame(game.id)}
                          aria-label={`Delete game against ${game.botName}`}
                          title="Delete this game from history"
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                    {expanded && (
                      <div className="history-moves-preview" translate="no">
                        {pairs.length ? pairs.join('  ') : 'No moves were played in this game.'}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
              )}
            </>
          )}
        </Card>

        <Card className="history-blends-card">
          <CardHeader
            icon={<Users size={18} />}
            title="Custom blends"
            subtitle={`${bots.length} saved on this device`}
            action={
              <Button variant="ghost" size="sm" onClick={() => onNavigate('players')}>
                Manage <ArrowRight size={14} />
              </Button>
            }
          />
          {!currentName && bots.length === 0 ? (
            <EmptyState
              icon={<Users size={22} />}
              title="No custom blends yet"
              action={
                <Button variant="primary" onClick={() => onNavigate('players')}>
                  <Users size={16} /> Build a blend
                </Button>
              }
            >
              Pick imported accounts or historical players on Create custom opponent, give the blend a name and save it. It
              will be listed here.
            </EmptyState>
          ) : (
            <>
              {bots.length > 1 && (
                <FilterBar
                  count={`${visibleBots.length} of ${bots.length} saved blends`}
                  onReset={hasBotFilter ? () => setBotQuery('') : undefined}
                >
                  <FilterSearch
                    value={botQuery}
                    onChange={setBotQuery}
                    placeholder="Search blend names…"
                    ariaLabel="Search saved blends"
                  />
                </FilterBar>
              )}
              {hasBotFilter && visibleBots.length === 0 ? (
                <div className="filter-empty">No blends match these filters.</div>
              ) : (
            <div className="saved-bots-list">
              {currentName && !hasBotFilter && (
                <div className="saved-bot-row is-current">
                  <div className="saved-bot-main">
                    <strong>
                      {currentName} <Badge tone="green">Current builder blend</Badge>
                    </strong>
                    <span>
                      {currentMembers.length
                        ? currentMembers.map((m) => `${m.name} ${m.percent.toFixed(0)}%`).join(' · ')
                        : 'No players selected'}
                    </span>
                    <span className="history-blend-meta">Loaded in the blend builder · not saved as a bot</span>
                  </div>
                  <div className="saved-bot-actions">
                    <Button variant="ghost" size="sm" onClick={() => onNavigate('players')}>
                      Edit
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => onNavigate('play', { blend: true, playAs: 'w' })}>
                      <PlayIcon size={13} /> Play
                    </Button>
                  </div>
                </div>
              )}
              {visibleBots.map((bot) => {
                const members = blendMembers(bot.config, accounts);
                return (
                  <div className="saved-bot-row" key={bot.id}>
                    <div className="saved-bot-main">
                      <strong>{bot.name}</strong>
                      <span>
                        {members.length
                          ? members.map((m) => `${m.name} ${m.percent.toFixed(0)}%`).join(' · ')
                          : 'No players selected'}
                      </span>
                      <span className="history-blend-meta">
                        Saved {formatDate(bot.createdAt)}
                      </span>
                    </div>
                    <div className="saved-bot-actions">
                      <Button variant="ghost" size="sm" onClick={() => onNavigate('players')} title="Open the blend builder">
                        Edit
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onNavigate('play', { botId: bot.id, playAs: 'w' })}
                        title={`Start a game against ${bot.name}`}
                      >
                        <PlayIcon size={13} /> Play
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => void removeBot(bot.id)}
                        aria-label={`Delete ${bot.name}`}
                        title="Delete saved blend"
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
              )}
            </>
          )}
          <p className="history-blends-note">
            <Clock size={13} /> Custom blends keep their player weights and time-control choices.
          </p>
        </Card>
      </div>
      {deepReviewGame && <DeepReviewModal game={deepReviewGame} onClose={() => setDeepReviewGame(null)} />}
    </div>
  );
}
