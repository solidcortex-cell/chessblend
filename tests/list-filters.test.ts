import { describe, expect, it } from 'vitest';
import {
  filterAccounts,
  filterActiveGames,
  filterHistoryGames,
  filterLegendsByFacets,
  filterSavedBots,
  matchesQuery,
} from '../src/lib/listFilters';
import { LEGENDS } from '../src/data/legends';
import type { ActiveGame } from '../src/lib/activeGames';
import type { HistoryGame } from '../src/lib/gameHistory';
import type { PlayerAccount, SavedBot } from '../src/types';

function activeGame(overrides: Partial<ActiveGame>): ActiveGame {
  return {
    id: 'g1',
    createdAt: 1,
    updatedAt: 1,
    playerColor: 'w',
    botColor: 'b',
    moves: [],
    historyUcis: [],
    fen: 'start',
    turn: 'w',
    lastMove: null,
    botName: 'Blend A',
    legendId: null,
    selectedBotId: '',
    activeBotName: null,
    config: { accounts: [], legends: [], tcInfluence: {} as never },
    tcOverrides: {},
    sideChoice: 'w',
    botInfo: null,
    ...overrides,
  };
}

function historyGame(overrides: Partial<HistoryGame>): HistoryGame {
  return {
    id: 'h1',
    playedAt: 1,
    createdAt: 1,
    botName: 'Rival Bot',
    legendId: null,
    selectedBotId: '',
    botConfig: { accounts: [], legends: [], tcInfluence: {} as never },
    playerColor: 'w',
    result: 'win',
    title: 'Win',
    reason: 'checkmate',
    termination: 'checkmate',
    moves: [],
    ...overrides,
  };
}

function account(overrides: Partial<PlayerAccount>): PlayerAccount {
  return {
    id: 'a1',
    platform: 'chesscom',
    username: 'PlayerOne',
    displayName: 'Player One',
    importedAt: 1,
    updatedAt: 1,
    games: [],
    counts: { imported: 0, skipped: 0, duplicates: 0, variantsSkipped: 0 },
    ...overrides,
  };
}

describe('list filters', () => {
  it('matches text without case or accents', () => {
    expect(matchesQuery('  jose ', 'José García')).toBe(true);
    expect(matchesQuery('blitz', 'Rapid game')).toBe(false);
    expect(matchesQuery('', 'anything')).toBe(true);
  });

  it('filters active games by text and turn', () => {
    const games = [
      activeGame({ id: 'a', botName: 'Alpha', turn: 'w', playerColor: 'w', moves: [{ san: 'e4', uci: 'e2e4', color: 'w' }] }),
      activeGame({ id: 'b', botName: 'Beta', turn: 'w', playerColor: 'b', moves: [{ san: 'd4', uci: 'd2d4', color: 'w' }] }),
    ];
    expect(filterActiveGames(games, '', 'you').map((g) => g.id)).toEqual(['a']);
    expect(filterActiveGames(games, '', 'bot').map((g) => g.id)).toEqual(['b']);
    expect(filterActiveGames(games, 'd4', 'all').map((g) => g.id)).toEqual(['b']);
  });

  it('shows local two-player games only under all turns', () => {
    const self = activeGame({ id: 's', selfPlay: true, botName: 'Yourself', turn: 'b', playerColor: 'w' });
    expect(filterActiveGames([self], '', 'all').map((g) => g.id)).toEqual(['s']);
    expect(filterActiveGames([self], '', 'you')).toHaveLength(0);
    expect(filterActiveGames([self], '', 'bot')).toHaveLength(0);
  });

  it('shows live AI vs AI matches only under all turns', () => {
    const arena = activeGame({
      id: 'arena',
      arena: true,
      botName: 'Fischer vs Tal',
      arenaWhite: { name: 'Fischer', legendId: 'fischer' },
      arenaBlack: { name: 'Tal', legendId: 'tal' },
      playerColor: 'w',
      turn: 'w',
      moves: [{ san: 'e4', uci: 'e2e4', color: 'w' }],
    });
    expect(filterActiveGames([arena], '', 'all').map((g) => g.id)).toEqual(['arena']);
    expect(filterActiveGames([arena], '', 'you')).toHaveLength(0);
    expect(filterActiveGames([arena], '', 'bot')).toHaveLength(0);
    expect(filterActiveGames([arena], 'tal', 'all').map((g) => g.id)).toEqual(['arena']);
    expect(filterActiveGames([arena], 'e4', 'all').map((g) => g.id)).toEqual(['arena']);
  });

  it('filters history games by result and search text', () => {
    const games = [
      historyGame({ id: 'a', botName: 'Kasparov', result: 'win' }),
      historyGame({ id: 'b', botName: 'Tal', result: 'loss' }),
      historyGame({ id: 'c', botName: 'Fischer', result: 'draw' }),
    ];
    expect(filterHistoryGames(games, '', 'loss').map((g) => g.id)).toEqual(['b']);
    expect(filterHistoryGames(games, 'fischer', 'all').map((g) => g.id)).toEqual(['c']);
    expect(filterHistoryGames(games, '', 'all')).toHaveLength(3);
  });

  it('filters accounts by platform and query', () => {
    const accounts = [
      account({ id: 'c', platform: 'chesscom', displayName: 'Magnus C', username: 'magnus' }),
      account({ id: 'l', platform: 'lichess', displayName: 'Magnus L', username: 'drnykterstein' }),
      account({ id: 'p', platform: 'pgn', displayName: 'Study', username: 'Study' }),
    ];
    expect(filterAccounts(accounts, '', 'lichess').map((a) => a.id)).toEqual(['l']);
    expect(filterAccounts(accounts, 'magnus', 'all').map((a) => a.id)).toEqual(['c', 'l']);
    expect(filterAccounts(accounts, 'drnyk', 'all').map((a) => a.id)).toEqual(['l']);
  });

  it('filters saved bots and legend facets', () => {
    const bots = [
      { id: '1', name: 'Club Blend', config: { accounts: [], tcInfluence: {} as never }, createdAt: 1 },
      { id: '2', name: 'Sharp Bot', config: { accounts: [], tcInfluence: {} as never }, createdAt: 2 },
    ] satisfies SavedBot[];
    expect(filterSavedBots(bots, 'sharp').map((bot) => bot.id)).toEqual(['2']);
    const attacking = filterLegendsByFacets(LEGENDS, 'Attacking', 'all');
    expect(attacking.length).toBeGreaterThan(0);
    expect(attacking.every((legend) => legend.style.includes('Attacking'))).toBe(true);
    const hungary = filterLegendsByFacets(LEGENDS, 'Attacking', 'Hungary');
    expect(hungary.every((legend) => legend.country === 'Hungary')).toBe(true);
  });
});
