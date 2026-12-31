import {
  DEFAULT_TC_INFLUENCE,
  TIME_CLASSES,
  type BlendConfig,
  type Color,
  type TimeClass,
} from '../types';
import type { BotMoveResult } from './bot';

export interface ActiveGameMove {
  san: string;
  uci: string;
  color: Color;
}

export type ActiveGameBotInfo = BotMoveResult & { warnings: string[] };

export interface ActiveArenaSide {
  name: string;
  legendId: string | null;
}

export interface ActiveArenaAccuracy {
  w: number | null;
  b: number | null;
}

/**
 * One ongoing game. It holds the board state plus the bot setup, so the Play
 * page can rebuild the exact game and continue it after a reload.
 */
export interface ActiveGame {
  id: string;
  createdAt: number;
  updatedAt: number;
  playerColor: Color;
  botColor: Color;
  moves: ActiveGameMove[];
  historyUcis: string[];
  fen: string;
  turn: Color;
  lastMove: { from: string; to: string } | null;
  botName: string;
  legendId: string | null;
  /** Opening chosen for Coach Fen, e.g. "sicilian". */
  coachOpeningId?: string;
  selectedBotId: string;
  activeBotName: string | null;
  config: BlendConfig;
  tcOverrides: Partial<Record<TimeClass, boolean>>;
  sideChoice: 'w' | 'b' | 'random';
  botInfo: ActiveGameBotInfo | null;
  /** True for a local two-player game where the player moves both sides. */
  selfPlay?: boolean;
  /**
   * True for a live AI vs AI arena match. These records come from the arena
   * runner and stay in memory while the match runs; they are never saved.
   */
  arena?: boolean;
  arenaWhite?: ActiveArenaSide;
  arenaBlack?: ActiveArenaSide;
  /** Live accuracy for each side, or null until that side has a graded move. */
  arenaAccuracy?: ActiveArenaAccuracy;
  arenaStatus?: 'playing' | 'paused' | 'simulating';
}

export const ACTIVE_GAMES_KEY = 'chessblend.activeGames';
export const MAX_ACTIVE_GAMES = 30;

function isColor(value: unknown): value is Color {
  return value === 'w' || value === 'b';
}

export function newActiveGameId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `game-${crypto.randomUUID()}`;
    }
  } catch {
    /* fall back to a time-based id */
  }
  return `game-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Check one stored record and rebuild it. Returns null when it is not usable. */
export function sanitizeActiveGame(raw: unknown): ActiveGame | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  // Arena matches are live only; a stored arena record cannot be resumed on Play.
  if (r.arena === true) return null;
  if (typeof r.id !== 'string' || !r.id) return null;
  if (typeof r.fen !== 'string' || !r.fen) return null;
  if (!Array.isArray(r.moves)) return null;
  const moves: ActiveGameMove[] = [];
  for (const item of r.moves) {
    if (!item || typeof item !== 'object') return null;
    const m = item as Record<string, unknown>;
    if (typeof m.san !== 'string' || typeof m.uci !== 'string' || !isColor(m.color)) return null;
    moves.push({ san: m.san, uci: m.uci, color: m.color });
  }
  if (!isColor(r.playerColor) || !isColor(r.botColor) || !isColor(r.turn)) return null;

  const historyUcis = Array.isArray(r.historyUcis)
    ? r.historyUcis.filter((x): x is string => typeof x === 'string')
    : moves.map((m) => m.uci);

  const cfgRaw = r.config && typeof r.config === 'object' ? (r.config as Record<string, unknown>) : {};
  const configName = typeof cfgRaw.name === 'string' ? cfgRaw.name.trim().slice(0, 40) : '';
  const accountsRaw = Array.isArray(cfgRaw.accounts) ? cfgRaw.accounts : [];
  const accounts = accountsRaw
    .flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const acc = entry as Record<string, unknown>;
      if (typeof acc.accountId !== 'string' || typeof acc.percent !== 'number' || !Number.isFinite(acc.percent)) return [];
      return [{ accountId: acc.accountId, percent: Math.max(0, acc.percent) }];
    })
    .slice(0, 6);

  const legendsRaw = Array.isArray(cfgRaw.legends) ? cfgRaw.legends : [];
  const legends = legendsRaw
    .flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const leg = entry as Record<string, unknown>;
      if (typeof leg.legendId !== 'string' || typeof leg.percent !== 'number' || !Number.isFinite(leg.percent)) return [];
      return [{ legendId: leg.legendId, percent: Math.max(0, leg.percent) }];
    })
    .slice(0, Math.max(0, 6 - accounts.length));

  const tcRaw = cfgRaw.tcInfluence && typeof cfgRaw.tcInfluence === 'object' ? (cfgRaw.tcInfluence as Record<string, unknown>) : {};
  const tcInfluence = {} as Record<TimeClass, number>;
  for (const tc of TIME_CLASSES) {
    const v = tcRaw[tc];
    tcInfluence[tc] = typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : DEFAULT_TC_INFLUENCE[tc];
  }

  const tcOvRaw = r.tcOverrides && typeof r.tcOverrides === 'object' ? (r.tcOverrides as Record<string, unknown>) : {};
  const tcOverrides: Partial<Record<TimeClass, boolean>> = {};
  for (const tc of TIME_CLASSES) {
    if (typeof tcOvRaw[tc] === 'boolean') tcOverrides[tc] = tcOvRaw[tc];
  }

  const lastMoveRaw = r.lastMove && typeof r.lastMove === 'object' ? (r.lastMove as Record<string, unknown>) : null;
  const lastMove =
    lastMoveRaw && typeof lastMoveRaw.from === 'string' && typeof lastMoveRaw.to === 'string'
      ? { from: lastMoveRaw.from, to: lastMoveRaw.to }
      : null;

  const sideChoice: 'w' | 'b' | 'random' =
    r.sideChoice === 'w' || r.sideChoice === 'b' || r.sideChoice === 'random' ? r.sideChoice : r.playerColor;

  return {
    id: r.id,
    createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : Date.now(),
    updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : Date.now(),
    playerColor: r.playerColor,
    botColor: r.botColor,
    moves,
    historyUcis,
    fen: r.fen,
    turn: r.turn,
    lastMove,
    botName: typeof r.botName === 'string' && r.botName ? r.botName : 'Bot',
    legendId: typeof r.legendId === 'string' ? r.legendId : null,
    ...(typeof r.coachOpeningId === 'string' && r.coachOpeningId ? { coachOpeningId: r.coachOpeningId } : {}),
    selectedBotId: typeof r.selectedBotId === 'string' ? r.selectedBotId : '',
    activeBotName: typeof r.activeBotName === 'string' ? r.activeBotName : null,
    config: { ...(configName ? { name: configName } : {}), accounts, legends, tcInfluence },
    tcOverrides,
    sideChoice,
    botInfo: r.botInfo && typeof r.botInfo === 'object' ? (r.botInfo as ActiveGameBotInfo) : null,
    selfPlay: r.selfPlay === true,
  };
}

/** Put the game first. A game with the same id is replaced and its position is kept. */
export function upsertActiveGame(list: ActiveGame[], game: ActiveGame): ActiveGame[] {
  const existing = list.find((g) => g.id === game.id);
  const merged = existing ? { ...game, createdAt: existing.createdAt } : game;
  return [merged, ...list.filter((g) => g.id !== game.id)].slice(0, MAX_ACTIVE_GAMES);
}

export function removeActiveGameFromList(list: ActiveGame[], id: string): ActiveGame[] {
  return list.filter((g) => g.id !== id);
}

export function readActiveGames(): ActiveGame[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ACTIVE_GAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const games: ActiveGame[] = [];
    for (const item of parsed) {
      const game = sanitizeActiveGame(item);
      if (!game || seen.has(game.id)) continue;
      seen.add(game.id);
      games.push(game);
    }
    return games.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_ACTIVE_GAMES);
  } catch {
    return [];
  }
}

export function writeActiveGames(list: ActiveGame[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(ACTIVE_GAMES_KEY, JSON.stringify(list.slice(0, MAX_ACTIVE_GAMES)));
  } catch {
    /* ignore quota or privacy errors: the games stay in memory for this session */
  }
}

export function isPlayersTurn(game: Pick<ActiveGame, 'turn' | 'playerColor'>): boolean {
  return game.turn === game.playerColor;
}

/** Text for the side of an active-game row, e.g. "Your turn". */
export function turnLabel(game: Pick<ActiveGame, 'turn' | 'playerColor' | 'botName' | 'selfPlay'>): string {
  if (game.selfPlay) return game.turn === 'w' ? 'White to move' : 'Black to move';
  if (isPlayersTurn(game)) return 'Your turn';
  return `${game.botName}'s turn`;
}

export function turnColorLabel(turn: Color): string {
  return turn === 'w' ? 'White to move' : 'Black to move';
}
