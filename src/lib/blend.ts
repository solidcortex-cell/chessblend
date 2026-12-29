import {
  DEFAULT_TC_INFLUENCE,
  TIME_CLASSES,
  type BlendConfig,
  type BlendLegendWeight,
  type Color,
  type GameFilter,
  type PlayerAccount,
  type StoredGame,
  type TimeClass,
} from '../types';
import { LEGENDS, getLegend } from '../data/legends';
import { buildLegendBook } from './legends';
import { GAME_PHASES, emptyPhaseEloMap, summarizeWeightedElo, type PhaseEloMap } from './analysis';
import {
  clamp,
  normalizeFenKey,
  phaseForPly,
  replayMoves,
  replayUcis,
  scoreOf,
  weightedMedian,
} from './chess';

export interface WeightedGame {
  game: StoredGame;
  accountId: string;
  accountName: string;
  weight: number;
  accountShare: number;
  tcShare: number;
}

export interface BookPosition {
  total: number;
  moves: Record<string, number>;
}

export type ThinkPhase = 'opening' | 'middlegame' | 'endgame';

export interface BlendBook {
  positions: Record<string, BookPosition>;
  thinkMedians: Record<ThinkPhase, number | null>;
  /** Playing style measured from the selected games (0-100), or null without moves. */
  style: { aggression: number | null; endgame: number | null };
  sampleGames: number;
  positionsCount: number;
}

export interface CombinedStyleProfile {
  /** Short weighted style labels, strongest first. */
  traits: string[];
  aggression: number | null;
  endgame: number | null;
  summary: string;
}

export interface BlendLegendShare {
  legendId: string;
  name: string;
  share: number;
  rawPercent: number;
  strength: number;
  accent: string;
}

export interface BlendData {
  weightedGames: WeightedGame[];
  book: BlendBook;
  accountShares: { accountId: string; name: string; share: number; rawPercent: number; games: number }[];
  legendShares: BlendLegendShare[];
  tcShares: Record<TimeClass, number>;
  rawSelectedGames: number;
  totalWeight: number;
  /** Combined playing style of all active players in the blend. */
  style: CombinedStyleProfile;
}

export function sanitizeConfig(config: BlendConfig | undefined | null): BlendConfig {
  const name = typeof config?.name === 'string' ? config.name.trim().slice(0, 40) : '';
  return {
    ...(name ? { name } : {}),
    accounts: (config?.accounts ?? []).map((a) => ({ accountId: a.accountId, percent: clamp(Number(a.percent) || 0, 0, 100) })),
    legends: (config?.legends ?? []).map((l) => ({ legendId: l.legendId, percent: clamp(Number(l.percent) || 0, 0, 100) })),
    tcInfluence: TIME_CLASSES.reduce(
      (acc, tc) => {
        acc[tc] = clamp(Number(config?.tcInfluence?.[tc] ?? DEFAULT_TC_INFLUENCE[tc]) || 0, 0, 100);
        return acc;
      },
      {} as Record<TimeClass, number>,
    ),
  };
}

/** Keep only existing accounts and legends, at most six entries in total. */
export function normalizeBlendConfig(accounts: PlayerAccount[], config: BlendConfig): BlendConfig {
  const ids = new Set(accounts.map((a) => a.id));
  const legendIds = new Set(LEGENDS.map((l) => l.id));
  const clean = sanitizeConfig(config);
  const seen = new Set<string>();
  const selected = clean.accounts.filter((a) => {
    if (!ids.has(a.accountId) || seen.has(a.accountId)) return false;
    seen.add(a.accountId);
    return true;
  }).slice(0, 6);
  const seenLegends = new Set<string>();
  const selectedLegends: BlendLegendWeight[] = (clean.legends ?? []).filter((l) => {
    if (!legendIds.has(l.legendId) || seenLegends.has(l.legendId)) return false;
    seenLegends.add(l.legendId);
    return true;
  }).slice(0, Math.max(0, 6 - selected.length));
  return { ...(clean.name ? { name: clean.name } : {}), accounts: selected, legends: selectedLegends, tcInfluence: clean.tcInfluence };
}

export function defaultBlendConfig(accounts: PlayerAccount[] = []): BlendConfig {
  return {
    accounts: accounts.slice(0, 6).map((a) => ({ accountId: a.id, percent: 100 })),
    legends: [],
    tcInfluence: { ...DEFAULT_TC_INFLUENCE },
  };
}

/** Total number of players (accounts plus historical players) in a blend. */
export function blendEntryCount(config: BlendConfig | undefined | null): number {
  return (config?.accounts?.length ?? 0) + (config?.legends?.length ?? 0);
}

function rawShareSum(config: BlendConfig): number {
  return [...config.accounts, ...(config.legends ?? [])].reduce((sum, entry) => sum + entry.percent, 0);
}

export function effectiveAccountShares(accounts: PlayerAccount[], config: BlendConfig): { accountId: string; share: number; rawPercent: number }[] {
  const clean = normalizeBlendConfig(accounts, config);
  const rawSum = rawShareSum(clean);
  return clean.accounts.map((a) => ({
    accountId: a.accountId,
    rawPercent: a.percent,
    share: rawSum > 0 ? a.percent / rawSum : 0,
  }));
}

/**
 * Blend weighting, in plain terms:
 * 1. Account sliders are normalized to shares that sum to 1.
 * 2. Each account's share is split across time controls by that time
 *    control's influence (normalized over the time controls the account has).
 * 3. Every game in that account/time-control bin gets the same weight.
 * Age never enters the formula.
 */
export function buildBlendData(accounts: PlayerAccount[], configInput: BlendConfig, options: { withBook?: boolean; botColor?: Color } = {}): BlendData {
  const config = normalizeBlendConfig(accounts, configInput);
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const rawSum = rawShareSum(config);
  const accountShares: BlendData['accountShares'] = [];
  const legendShares: BlendLegendShare[] = [];
  const tcShares: Record<TimeClass, number> = {
    bullet: 0,
    blitz: 0,
    rapid: 0,
    classical: 0,
    correspondence: 0,
    other: 0,
  };
  const weightedGames: WeightedGame[] = [];
  const rawCountByTc: Record<TimeClass, number> = { ...tcShares };

  for (const entry of config.accounts) {
    const account = accountById.get(entry.accountId);
    if (!account) continue;
    const share = rawSum > 0 ? entry.percent / rawSum : 0;
    const byTc = new Map<TimeClass, StoredGame[]>();
    for (const game of account.games) {
      if (!byTc.has(game.timeClass)) byTc.set(game.timeClass, []);
      byTc.get(game.timeClass)!.push(game);
    }
    const activeTcs = TIME_CLASSES.filter((tc) => (byTc.get(tc)?.length ?? 0) > 0 && config.tcInfluence[tc] > 0);
    const inflSum = activeTcs.reduce((s, tc) => s + config.tcInfluence[tc], 0);
    accountShares.push({
      accountId: account.id,
      name: account.displayName,
      share,
      rawPercent: entry.percent,
      games: account.games.length,
    });
    if (share <= 0 || inflSum <= 0) continue;
    for (const tc of activeTcs) {
      const games = byTc.get(tc) ?? [];
      const tcShare = (config.tcInfluence[tc] / inflSum) * share;
      tcShares[tc] += tcShare;
      rawCountByTc[tc] += games.length;
      const perGame = tcShare / games.length;
      for (const game of games) {
        weightedGames.push({
          game,
          accountId: account.id,
          accountName: account.displayName,
          weight: perGame,
          accountShare: share,
          tcShare,
        });
      }
    }
  }

  for (const entry of config.legends ?? []) {
    const legend = getLegend(entry.legendId);
    if (!legend) continue;
    const share = rawSum > 0 ? entry.percent / rawSum : 0;
    legendShares.push({
      legendId: legend.id,
      name: legend.name,
      share,
      rawPercent: entry.percent,
      strength: legend.strength,
      accent: legend.accent,
    });
  }

  const book =
    options.withBook === false
      ? { positions: {}, thinkMedians: { opening: null, middlegame: null, endgame: null }, style: { aggression: null, endgame: null }, sampleGames: 0, positionsCount: 0 }
      : buildBook(weightedGames);
  let legendSampleLines = 0;
  const activeAccountWeight = weightedGames.reduce((sum, item) => sum + item.weight, 0);
  let aggressionSum = book.style.aggression !== null ? book.style.aggression * activeAccountWeight : 0;
  let aggressionWeight = book.style.aggression !== null ? activeAccountWeight : 0;
  const styleWeights = new Map<string, number>();
  const addStyleTrait = (trait: string, weight: number) => {
    if (!(weight > 0)) return;
    styleWeights.set(trait, (styleWeights.get(trait) ?? 0) + weight);
  };
  if (options.withBook !== false) {
    // Describe the measured account play with a few plain style labels.
    if (book.style.aggression !== null) {
      addStyleTrait(
        book.style.aggression >= 65 ? 'Attacking' : book.style.aggression <= 35 ? 'Positional' : 'Balanced',
        activeAccountWeight,
      );
      if (book.style.aggression >= 60 && book.style.endgame !== null && book.style.endgame <= 25) {
        addStyleTrait('Direct attacks', activeAccountWeight);
      }
    }
    if (book.style.endgame !== null && book.style.endgame >= 60) {
      addStyleTrait('Endgames', activeAccountWeight);
    }
    for (const share of legendShares) {
      if (!(share.share > 0)) continue;
      const legend = getLegend(share.legendId);
      if (!legend) continue;
      const legendBook = buildLegendBook(legend, options.botColor);
      const legendAggression = legendBook.style.aggression;
      if (legendAggression !== null) {
        aggressionSum += legendAggression * share.share;
        aggressionWeight += share.share;
      }
      for (const trait of legend.style) {
        addStyleTrait(trait, share.share / Math.max(1, legend.style.length));
      }
      const scale = share.share;
      for (const [key, source] of Object.entries(legendBook.positions)) {
        const target = book.positions[key] ?? (book.positions[key] = { total: 0, moves: {} });
        target.total += source.total * scale;
        for (const [uci, count] of Object.entries(source.moves)) {
          target.moves[uci] = (target.moves[uci] ?? 0) + count * scale;
        }
      }
      legendSampleLines += legendBook.sampleGames;
    }
  }
  const combinedAggression = aggressionWeight > 0 ? Math.round(aggressionSum / aggressionWeight) : null;
  const combinedEndgame = book.style.endgame;
  const traits = [...styleWeights.entries()]
    .filter(([, weight]) => weight > 1e-9)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([trait]) => trait);
  const summaryParts: string[] = [];
  if (traits.length) summaryParts.push(traits.join(' · '));
  if (combinedAggression !== null) summaryParts.push(`Aggression ${combinedAggression}/100`);
  if (combinedEndgame !== null) summaryParts.push(`Endgame frequency ${combinedEndgame}/100`);
  const summary = summaryParts.length ? `Combined style: ${summaryParts.join(' · ')}.` : 'Combined style: no move data yet.';
  return {
    weightedGames,
    book: {
      ...book,
      style: { aggression: combinedAggression, endgame: combinedEndgame },
      sampleGames: book.sampleGames + legendSampleLines,
      positionsCount: Object.keys(book.positions).length,
    },
    accountShares,
    legendShares,
    tcShares,
    rawSelectedGames: weightedGames.length,
    totalWeight: weightedGames.reduce((s, g) => s + g.weight, 0),
    style: { traits, aggression: combinedAggression, endgame: combinedEndgame, summary },
  };
}

export type BlendEloSource = 'analysis' | 'legends' | 'mixed';

export interface BlendEloSummary {
  elo: number;
  accuracy: number;
  acpl: number;
  games: number;
  weight: number;
  source: BlendEloSource;
  phases: PhaseEloMap;
}

/**
 * Weighted base Elo by share. Account Elo comes only from engine-analyzed moves
 * in the selected games; site ratings are never used. Historical players use
 * their strength target. Phase Elo uses only moves from that phase.
 */
export function summarizeBlendElo(blend: BlendData): BlendEloSummary | null {
  const accountSummary = summarizeWeightedElo(blend.weightedGames);
  const gamesByAccount = new Map<string, WeightedGame[]>();
  for (const item of blend.weightedGames) {
    if (!(item.weight > 0)) continue;
    const list = gamesByAccount.get(item.accountId);
    if (list) list.push(item);
    else gamesByAccount.set(item.accountId, [item]);
  }
  let weight = 0;
  let eloSum = 0;
  let usedAnalysis = false;
  let usedLegends = false;
  const phaseAcc = Object.fromEntries(
    GAME_PHASES.map((phase) => [
      phase,
      { weight: 0, accWeight: 0, elo: 0, acc: 0, acpl: 0, moves: 0, games: 0 },
    ]),
  ) as Record<
    (typeof GAME_PHASES)[number],
    { weight: number; accWeight: number; elo: number; acc: number; acpl: number; moves: number; games: number }
  >;
  for (const account of blend.accountShares) {
    if (!(account.share > 0)) continue;
    const items = gamesByAccount.get(account.accountId);
    if (!items?.length) continue;
    const summary = summarizeWeightedElo(items);
    if (!summary || !(summary.weight > 0)) continue;
    weight += account.share;
    eloSum += summary.elo * account.share;
    usedAnalysis = true;
    for (const phase of GAME_PHASES) {
      const item = summary.phases[phase];
      const bucket = phaseAcc[phase];
      if (item.elo !== null) {
        bucket.weight += account.share;
        bucket.elo += item.elo * account.share;
        bucket.moves += item.moves;
        bucket.games += item.games;
      }
      if (item.accuracy !== null && item.acpl !== null) {
        bucket.accWeight += account.share;
        bucket.acc += item.accuracy * account.share;
        bucket.acpl += item.acpl * account.share;
      }
    }
  }
  for (const legend of blend.legendShares) {
    if (!(legend.share > 0)) continue;
    weight += legend.share;
    eloSum += legend.strength * legend.share;
    usedLegends = true;
    for (const phase of GAME_PHASES) {
      const bucket = phaseAcc[phase];
      bucket.weight += legend.share;
      bucket.elo += legend.strength * legend.share;
    }
  }
  if (!(weight > 0)) return null;
  const sources = [usedAnalysis && 'analysis', usedLegends && 'legends'].filter(Boolean);
  const source: BlendEloSource = sources.length > 1 ? 'mixed' : ((sources[0] as BlendEloSource | undefined) ?? 'analysis');
  const phases = emptyPhaseEloMap();
  for (const phase of GAME_PHASES) {
    const bucket = phaseAcc[phase];
    phases[phase] = {
      elo: bucket.weight > 0 ? bucket.elo / bucket.weight : null,
      accuracy: bucket.accWeight > 0 ? bucket.acc / bucket.accWeight : null,
      acpl: bucket.accWeight > 0 ? bucket.acpl / bucket.accWeight : null,
      moves: bucket.moves,
      games: bucket.games,
    };
  }
  return {
    elo: eloSum / weight,
    accuracy: accountSummary?.accuracy ?? 0,
    acpl: accountSummary?.acpl ?? 0,
    games: accountSummary?.games ?? 0,
    weight,
    source,
    phases,
  };
}

/** Learn positions, move frequencies, and clock-use medians from weighted player games. */
export function buildBook(weightedGames: WeightedGame[]): BlendBook {
  const positions: Record<string, BookPosition> = {};
  const thinkValues: Record<ThinkPhase, { value: number; weight: number }[]> = {
    opening: [],
    middlegame: [],
    endgame: [],
  };
  const countedGames = new Set<string>();
  let styleMoveWeight = 0;
  let captureWeight = 0;
  let checkWeight = 0;
  let advancedPawnWeight = 0;
  let endgameMoveWeight = 0;

  for (const item of weightedGames) {
    const { game, weight } = item;
    if (!(weight > 0)) continue;
    let ucis = game.ucis;
    if (!ucis || ucis.length !== game.moves.length) {
      try {
        ucis = replayMoves(game.moves, game.startFen).ucis;
      } catch {
        continue;
      }
    }
    let positionsAfter: string[];
    try {
      positionsAfter = replayUcis(ucis, game.startFen).positions;
    } catch {
      continue;
    }
    countedGames.add(game.recordId);
    for (let i = 0; i < ucis.length; i++) {
      const isPlayerMove = (i % 2 === 0 ? 'w' : 'b') === game.playerColor;
      if (!isPlayerMove) continue;
      const san = game.moves[i] ?? '';
      styleMoveWeight += weight;
      if (san.includes('x')) captureWeight += weight;
      if (/[+#]$/.test(san)) checkWeight += weight;
      const pawnDest = /^[a-h](?:x[a-h])?([1-8])/.exec(san);
      if (pawnDest) {
        const rank = Number(pawnDest[1]);
        if ((game.playerColor === 'w' && rank >= 5) || (game.playerColor === 'b' && rank <= 4)) advancedPawnWeight += weight;
      }
      if (positionsAfter[i + 1] && phaseForPly(positionsAfter[i + 1], i + 1) === 'endgame') endgameMoveWeight += weight;
      const key = normalizeFenKey(positionsAfter[i]);
      if (!positions[key]) positions[key] = { total: 0, moves: {} };
      const entry = positions[key];
      entry.total += weight;
      entry.moves[ucis[i]] = (entry.moves[ucis[i]] ?? 0) + weight;

      const remaining = game.clocks?.[i];
      const initial = game.initialClock;
      if (remaining !== null && remaining !== undefined && initial && initial > 0) {
        const previous = i >= 2 ? game.clocks?.[i - 2] : initial;
        if (previous !== null && previous !== undefined) {
          const inc = game.increment ?? 0;
          const spent = previous - remaining + inc;
          if (spent > -0.5 && spent <= previous + inc + 1) {
            const phase = phaseForPly(positionsAfter[i], i);
            thinkValues[phase].push({ value: clamp(spent, 0, Math.max(0.1, previous + inc)), weight });
          }
        }
      }
    }
  }

  const aggression =
    styleMoveWeight > 0
      ? Math.round(
          clamp(
            ((captureWeight / styleMoveWeight) / 0.2) * 0.35 +
              ((checkWeight / styleMoveWeight) / 0.1) * 0.35 +
              ((advancedPawnWeight / styleMoveWeight) / 0.12) * 0.3,
            0,
            1,
          ) * 100,
        )
      : null;
  const endgame =
    styleMoveWeight > 0 ? Math.round(clamp((endgameMoveWeight / styleMoveWeight) / 0.35, 0, 1) * 100) : null;
  return {
    positions,
    thinkMedians: {
      opening: weightedMedian(thinkValues.opening),
      middlegame: weightedMedian(thinkValues.middlegame),
      endgame: weightedMedian(thinkValues.endgame),
    },
    style: { aggression, endgame },
    sampleGames: countedGames.size,
    positionsCount: Object.keys(positions).length,
  };
}

export interface BlendSummary {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  winPct: number;
  whiteGames: number;
  blackGames: number;
  tcCounts: Record<TimeClass, number>;
  firstDate: number | null;
  lastDate: number | null;
}

export function summarizeWeightedGames(items: WeightedGame[]): BlendSummary {
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let white = 0;
  let black = 0;
  let first: number | null = null;
  let last: number | null = null;
  const tcCounts: Record<TimeClass, number> = { bullet: 0, blitz: 0, rapid: 0, classical: 0, correspondence: 0, other: 0 };
  let weight = 0;
  let tcWeight = 0;
  const wdl = { win: 0, draw: 0, loss: 0 };
  for (const item of items) {
    if (!(item.weight > 0)) continue;
    weight += item.weight;
    tcWeight += 1;
    wdl[item.game.result] += 1;
    tcCounts[item.game.timeClass] += 1;
    if (item.game.playerColor === 'w') white++;
    else black++;
    if (item.game.date) {
      if (first === null || item.game.date < first) first = item.game.date;
      if (last === null || item.game.date > last) last = item.game.date;
    }
  }
  const total = wdl.win + wdl.draw + wdl.loss;
  wins = wdl.win;
  draws = wdl.draw;
  losses = wdl.loss;
  const n = total || 1;
  return {
    games: total,
    wins,
    draws,
    losses,
    scorePct: ((wins + 0.5 * draws) / n) * 100,
    winPct: (wins / n) * 100,
    whiteGames: white,
    blackGames: black,
    tcCounts,
    firstDate: first,
    lastDate: last,
  };
}

export function totalScore(games: StoredGame[]): number {
  return games.reduce((s, g) => s + scoreOf(g.result), 0);
}

/** Apply Scout filters. Dates are local calendar days; empty means no bound. */
export function filterGames(games: StoredGame[], filter: GameFilter): StoredGame[] {
  const fromTs = filter.from ? new Date(`${filter.from}T00:00:00`).getTime() : null;
  const toTs = filter.to ? new Date(`${filter.to}T23:59:59.999`).getTime() : null;
  const tcs = new Set(filter.timeClasses);
  return games.filter((game) => {
    if (filter.color !== 'all' && game.playerColor !== filter.color) return false;
    if (!tcs.has(game.timeClass)) return false;
    if (fromTs !== null && Number.isFinite(fromTs) && game.date < fromTs) return false;
    if (toTs !== null && Number.isFinite(toTs) && game.date > toTs) return false;
    return true;
  });
}

export function blendToWeightedGames(accounts: PlayerAccount[], config: BlendConfig): WeightedGame[] {
  return buildBlendData(accounts, config).weightedGames;
}

/** Look up a position in a learned book, optionally restricted to the legal moves in that position. */
export function lookupBook(book: BlendBook, fen: string, legalUcis?: string[]): { total: number; moves: Record<string, number> } {
  const entry = book.positions[normalizeFenKey(fen)];
  if (!entry) return { total: 0, moves: {} };
  if (!legalUcis) return { total: entry.total, moves: { ...entry.moves } };
  const moves: Record<string, number> = {};
  let total = 0;
  for (const uci of legalUcis) {
    const weight = entry.moves[uci];
    if (weight && weight > 0) {
      moves[uci] = weight;
      total += weight;
    }
  }
  return { total, moves };
}

// Weighted Elo averaging lives in analysis.ts; re-exported here for the blend pages.
export { summarizeWeightedElo };
