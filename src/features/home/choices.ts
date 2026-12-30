import type { PlayerAccount, SavedBot } from '../../types';
import { getLegend } from '../../data/legends';
import { TYPICAL_PLAYER, accountOpponent, botOpponent, legendOpponent, type Opponent } from '../game/opponent';

/** A short name for an opponent, such as "legend:tal", remembered between visits. */
export type ChoiceKey = string;

const KEY = 'chessblend.lastOpponent';
export const TYPICAL_KEY = 'typical';
export const FIRST_CHOICE = 'legend:tal';

export function resolveChoice(key: ChoiceKey, accounts: PlayerAccount[], bots: SavedBot[]): Opponent | null {
  if (key === TYPICAL_KEY) return TYPICAL_PLAYER;
  const cut = key.indexOf(':');
  const kind = key.slice(0, cut);
  const id = key.slice(cut + 1);
  if (kind === 'legend') return getLegend(id) ? legendOpponent(id) : null;
  if (kind === 'bot') {
    const bot = bots.find((b) => b.id === id);
    return bot ? botOpponent(bot, accounts) : null;
  }
  const account = kind === 'account' ? accounts.find((a) => a.id === id) : undefined;
  return account ? accountOpponent(account) : null;
}

export function readLastChoice(): ChoiceKey {
  try {
    return localStorage.getItem(KEY) ?? FIRST_CHOICE;
  } catch {
    return FIRST_CHOICE;
  }
}

export function rememberChoice(key: ChoiceKey): void {
  try {
    localStorage.setItem(KEY, key);
  } catch {
    /* Private mode: the choice lasts for this visit. */
  }
}
