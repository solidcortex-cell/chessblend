import type { LegendBot } from '../data/legends';
import type { ActiveGame } from './activeGames';
import type { HistoryGame } from './gameHistory';
import type { Platform, PlayerAccount, SavedBot } from '../types';

export type TurnFilter = 'all' | 'you' | 'bot';
export type ResultFilter = 'all' | 'win' | 'draw' | 'loss' | 'arena';
export type PlatformFilter = 'all' | Platform;

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** True when the query is empty or appears in at least one field. */
export function matchesQuery(query: string, ...fields: (string | number | null | undefined)[]): boolean {
  const needle = normalizeSearchText(query.trim());
  if (!needle) return true;
  return fields.some((field) => normalizeSearchText(String(field ?? '')).includes(needle));
}

export function filterActiveGames(games: ActiveGame[], query: string, turn: TurnFilter): ActiveGame[] {
  return games.filter((game) => {
    if (game.selfPlay || game.arena) {
      // Local two-player games and live AI vs AI matches have no "your" side,
      // so they only match "all turns".
      if (turn !== 'all') return false;
    } else {
      const yourTurn = game.turn === game.playerColor;
      if (turn === 'you' && !yourTurn) return false;
      if (turn === 'bot' && yourTurn) return false;
    }
    const last = game.moves[game.moves.length - 1];
    return matchesQuery(
      query,
      game.botName,
      game.playerColor === 'w' ? 'white' : 'black',
      game.moves.map((move) => move.san).join(' '),
      last?.san ?? '',
    );
  });
}

export function filterHistoryGames(games: HistoryGame[], query: string, result: ResultFilter): HistoryGame[] {
  return games.filter((game) => {
    // AI vs AI games have their own filter. Hosted bot challenges have no own
    // result, so they only match "All results".
    if (result === 'arena') {
      if (!game.arena) return false;
    } else if (result !== 'all' && (game.arena || game.spectator || game.result !== result)) {
      return false;
    }
    return matchesQuery(
      query,
      game.botName,
      game.title,
      game.reason,
      game.result,
      game.playerColor === 'w' ? 'white' : 'black',
      game.moves.map((move) => move.san).join(' '),
    );
  });
}

export function filterSavedBots(bots: SavedBot[], query: string): SavedBot[] {
  return bots.filter((bot) => matchesQuery(query, bot.name, bot.config.name ?? ''));
}

export function filterAccounts(accounts: PlayerAccount[], query: string, platform: PlatformFilter): PlayerAccount[] {
  return accounts.filter((account) => {
    if (platform !== 'all' && account.platform !== platform) return false;
    return matchesQuery(query, account.displayName, account.username, account.platform, account.title ?? '');
  });
}

export function filterLegendsByFacets(
  legends: LegendBot[],
  style: string,
  country: string,
): LegendBot[] {
  return legends.filter((legend) => {
    if (style !== 'all' && !legend.style.includes(style)) return false;
    if (country !== 'all' && legend.country !== country) return false;
    return true;
  });
}
