import { useMemo } from 'react';
import {
  DEFAULT_TC_INFLUENCE,
  TIME_CLASSES,
  type BlendConfig,
  type Color,
  type Difficulty,
  type PlayerAccount,
  type SavedBot,
  type TimeClass,
} from '../../types';
import { getLegend } from '../../data/legends';
import { buildBlendData, normalizeBlendConfig, summarizeBlendElo } from '../../lib/blend';
import { effectiveMaiaElo } from '../../lib/bot';
import { legendPortrait } from '../../lib/legendPortraits';
import { buildLegendBook } from '../../lib/legends';
import { PLAIN_COLOR, SLICE_COLORS, type Person } from '../../components/ui';

/** Who the player is up against. A legend, a saved mix, one imported player or nobody in particular. */
export interface Opponent {
  legendId: string | null;
  savedBotId: string;
  name: string | null;
  config: BlendConfig;
}

export type TimeChoices = Partial<Record<TimeClass, boolean>>;

/** Strength used when nothing is known about the opponent. */
const BASELINE_ELO = 1500;
const EMPTY_CONFIG: BlendConfig = { accounts: [], legends: [], tcInfluence: { ...DEFAULT_TC_INFLUENCE } };

export const TYPICAL_PLAYER: Opponent = { legendId: null, savedBotId: '', name: 'Average Joe', config: EMPTY_CONFIG };

export function legendOpponent(legendId: string): Opponent {
  return { legendId, savedBotId: '', name: null, config: EMPTY_CONFIG };
}

export function botOpponent(bot: SavedBot, accounts: PlayerAccount[]): Opponent {
  return { legendId: null, savedBotId: bot.id, name: bot.name, config: normalizeBlendConfig(accounts, bot.config) };
}

export function mixOpponent(config: BlendConfig): Opponent {
  return { legendId: null, savedBotId: '', name: config.name?.trim() || null, config };
}

export function accountOpponent(account: PlayerAccount): Opponent {
  return { legendId: null, savedBotId: '', name: null, config: { ...EMPTY_CONFIG, accounts: [{ accountId: account.id, percent: 100 }] } };
}

/** The people inside a mix, in a fixed order, each with a colour and a share. */
export function mixPeople(config: BlendConfig, accounts: PlayerAccount[]): Person[] {
  const found = [
    ...config.accounts.flatMap((entry) => {
      const account = accounts.find((a) => a.id === entry.accountId);
      return account ? [{ id: account.id, name: account.displayName, image: undefined, percent: entry.percent }] : [];
    }),
    ...(config.legends ?? []).flatMap((entry) => {
      const legend = getLegend(entry.legendId);
      return legend ? [{ id: legend.id, name: legend.name, image: legendPortrait(legend.id), percent: entry.percent }] : [];
    }),
  ];
  const total = found.reduce((sum, p) => sum + p.percent, 0);
  return found.map(({ percent, ...person }, i) => ({ ...person, share: total > 0 ? percent / total : 0, color: SLICE_COLORS[i % SLICE_COLORS.length] }));
}

export function opponentPeople(opponent: Opponent, accounts: PlayerAccount[]): Person[] {
  const legend = getLegend(opponent.legendId);
  if (legend) return [{ id: legend.id, name: legend.name, image: legendPortrait(legend.id), share: 1, color: SLICE_COLORS[0] }];
  const people = mixPeople(opponent.config, accounts);
  return people.length ? people : [{ id: 'typical', name: opponent.name ?? '?', share: 1, color: PLAIN_COLOR }];
}

export function mixName(people: Person[]): string {
  const names = people.filter((p) => p.share > 0).map((p) => p.name);
  if (names.length <= 1) return names[0] ?? 'Average Joe';
  const short = names.map((n) => n.split(' ').at(-1) ?? n);
  return names.length === 2 ? `${short[0]} + ${short[1]}` : `${short[0]}, ${short[1]} + ${names.length - 2} more`;
}

export function opponentName(opponent: Opponent, accounts: PlayerAccount[]): string {
  return getLegend(opponent.legendId)?.name ?? opponent.name ?? mixName(mixPeople(opponent.config, accounts));
}

/** Apply the in-game time control choices on top of the saved mix. */
export function withTimeChoices(config: BlendConfig, choices: TimeChoices): BlendConfig {
  const tcInfluence = { ...config.tcInfluence };
  for (const tc of TIME_CLASSES) {
    if (choices[tc] === true) tcInfluence[tc] = 0;
    else if (choices[tc] === false && tcInfluence[tc] === 0) tcInfluence[tc] = DEFAULT_TC_INFLUENCE[tc];
  }
  return { ...config, tcInfluence };
}

/** Everything the bot needs to play like this opponent. Rebuilt only when the inputs change. */
export function useOpponentBrain(opponent: Opponent, accounts: PlayerAccount[], botColor: Color, choices: TimeChoices, difficulty: Difficulty) {
  const legend = getLegend(opponent.legendId);
  const config = useMemo(() => withTimeChoices(opponent.config, choices), [opponent.config, choices]);
  const blend = useMemo(() => buildBlendData(accounts, config, { botColor }), [accounts, config, botColor]);
  const summary = useMemo(() => summarizeBlendElo(blend), [blend]);
  const legendBook = useMemo(() => (legend ? buildLegendBook(legend, botColor) : null), [legend, botColor]);
  const baseElo = legend?.strength ?? summary?.elo ?? BASELINE_ELO;
  return { legend, config, blend, summary, book: legendBook ?? blend.book, baseElo, elo: effectiveMaiaElo(baseElo, difficulty) };
}

export type OpponentBrain = ReturnType<typeof useOpponentBrain>;
