import {
  DEFAULT_TC_INFLUENCE,
  TIME_CLASSES,
  type BlendConfig,
  type Color,
  type Termination,
  type TimeClass,
} from '../types';
import type { ActiveGameMove } from './activeGames';

/** One bot in a finished AI vs AI arena match. */
export interface HistoryArenaSide {
  name: string;
  legendId: string | null;
}

/** One finished game against a bot, kept for the History page. */
export interface HistoryGame {
  id: string;
  playedAt: number;
  createdAt: number;
  botName: string;
  legendId: string | null;
  selectedBotId: string;
  botConfig: BlendConfig;
  playerColor: Color;
  result: 'win' | 'loss' | 'draw';
  title: string;
  reason: string;
  termination: Termination;
  moves: ActiveGameMove[];
  /** True for a local two-player game where the player moves both sides. */
  selfPlay?: boolean;
  /** True for a finished AI vs AI arena match. */
  arena?: boolean;
  /** The two bots in an arena match. Results are stored from White's point of view. */
  arenaWhite?: HistoryArenaSide;
  arenaBlack?: HistoryArenaSide;
  /** Link game: a friend match or a custom bot challenge. */
  online?: 'friend' | 'bot';
  /** Host of a bot challenge: ran the bot for a friend instead of playing. */
  spectator?: boolean;
}

export const GAME_HISTORY_KEY = 'chessblend.gameHistory';
export const MAX_HISTORY_GAMES = 60;

function isColor(value: unknown): value is Color {
  return value === 'w' || value === 'b';
}

function isResult(value: unknown): value is HistoryGame['result'] {
  return value === 'win' || value === 'loss' || value === 'draw';
}

function isTermination(value: unknown): value is Termination {
  return (
    value === 'checkmate' ||
    value === 'resignation' ||
    value === 'timeout' ||
    value === 'draw' ||
    value === 'abandoned' ||
    value === 'other'
  );
}

function cleanConfig(raw: unknown): BlendConfig {
  const cfg = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const name = typeof cfg.name === 'string' ? cfg.name.trim().slice(0, 40) : '';
  const accountsRaw = Array.isArray(cfg.accounts) ? cfg.accounts : [];
  const accounts = accountsRaw
    .flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const a = entry as Record<string, unknown>;
      if (typeof a.accountId !== 'string' || typeof a.percent !== 'number' || !Number.isFinite(a.percent)) return [];
      return [{ accountId: a.accountId, percent: Math.max(0, Math.min(100, a.percent)) }];
    })
    .slice(0, 6);
  const legendsRaw = Array.isArray(cfg.legends) ? cfg.legends : [];
  const legends = legendsRaw
    .flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const l = entry as Record<string, unknown>;
      if (typeof l.legendId !== 'string' || typeof l.percent !== 'number' || !Number.isFinite(l.percent)) return [];
      return [{ legendId: l.legendId, percent: Math.max(0, Math.min(100, l.percent)) }];
    })
    .slice(0, Math.max(0, 6 - accounts.length));
  const tcRaw = cfg.tcInfluence && typeof cfg.tcInfluence === 'object' ? (cfg.tcInfluence as Record<string, unknown>) : {};
  const tcInfluence = {} as Record<TimeClass, number>;
  for (const tc of TIME_CLASSES) {
    const value = tcRaw[tc];
    tcInfluence[tc] = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : DEFAULT_TC_INFLUENCE[tc];
  }
  return { ...(name ? { name } : {}), accounts, legends, tcInfluence };
}

function cleanArenaSide(raw: unknown): HistoryArenaSide | null {
  if (!raw || typeof raw !== 'object') return null;
  const side = raw as Record<string, unknown>;
  if (typeof side.name !== 'string' || !side.name.trim()) return null;
  return {
    name: side.name.trim(),
    legendId: typeof side.legendId === 'string' && side.legendId ? side.legendId : null,
  };
}

/** Check one stored record and rebuild it. Returns null when it is not usable. */
export function sanitizeHistoryGame(raw: unknown): HistoryGame | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return null;
  if (typeof r.botName !== 'string' || !r.botName.trim()) return null;
  if (!isColor(r.playerColor) || !isResult(r.result)) return null;
  if (!Array.isArray(r.moves)) return null;
  const moves: ActiveGameMove[] = [];
  for (const item of r.moves) {
    if (!item || typeof item !== 'object') return null;
    const m = item as Record<string, unknown>;
    if (typeof m.san !== 'string' || typeof m.uci !== 'string' || !isColor(m.color)) return null;
    moves.push({ san: m.san, uci: m.uci, color: m.color });
  }
  const arena = r.arena === true;
  const arenaWhite = arena ? cleanArenaSide(r.arenaWhite) : null;
  const arenaBlack = arena ? cleanArenaSide(r.arenaBlack) : null;
  const playedAt = typeof r.playedAt === 'number' && Number.isFinite(r.playedAt) ? r.playedAt : Date.now();
  const createdAt = typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : playedAt;
  const result = r.result;
  const title =
    typeof r.title === 'string' && r.title
      ? r.title
      : result === 'win'
        ? 'You win'
        : result === 'loss'
          ? 'You lose'
          : 'Draw';
  return {
    id: r.id,
    playedAt,
    createdAt,
    botName: r.botName.trim(),
    legendId: typeof r.legendId === 'string' && r.legendId ? r.legendId : null,
    selectedBotId: typeof r.selectedBotId === 'string' ? r.selectedBotId : '',
    botConfig: cleanConfig(r.botConfig),
    playerColor: r.playerColor,
    result,
    title,
    reason: typeof r.reason === 'string' && r.reason ? r.reason : 'Game finished',
    termination: isTermination(r.termination) ? r.termination : 'other',
    moves,
    selfPlay: r.selfPlay === true,
    ...(arena
      ? { arena: true, ...(arenaWhite ? { arenaWhite } : {}), ...(arenaBlack ? { arenaBlack } : {}) }
      : {}),
    ...(r.online === 'friend' || r.online === 'bot' ? { online: r.online } : {}),
    ...(r.online === 'bot' && r.spectator === true ? { spectator: true } : {}),
  };
}

export function upsertHistoryGame(list: HistoryGame[], game: HistoryGame): HistoryGame[] {
  const existing = list.find((g) => g.id === game.id);
  const merged = existing ? { ...game, createdAt: existing.createdAt } : game;
  return [merged, ...list.filter((g) => g.id !== game.id)]
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, MAX_HISTORY_GAMES);
}

export function removeHistoryGameFromList(list: HistoryGame[], id: string): HistoryGame[] {
  return list.filter((g) => g.id !== id);
}

export function readGameHistory(): HistoryGame[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(GAME_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const games: HistoryGame[] = [];
    for (const item of parsed) {
      const game = sanitizeHistoryGame(item);
      if (!game || seen.has(game.id)) continue;
      seen.add(game.id);
      games.push(game);
    }
    return games.sort((a, b) => b.playedAt - a.playedAt).slice(0, MAX_HISTORY_GAMES);
  } catch {
    return [];
  }
}

export function writeGameHistory(list: HistoryGame[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(GAME_HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY_GAMES)));
  } catch {
    /* ignore quota or privacy errors: history stays in memory for this session */
  }
}
