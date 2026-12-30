import {
  DEFAULT_SETTINGS,
  DIFFICULTIES,
  type AppSettings,
  type PlayerAccount,
  type SavedBot,
  type ScoutPreset,
} from '../types';

import { sanitizeActiveGame, type ActiveGame } from './activeGames';
import { sanitizeHistoryGame, type HistoryGame } from './gameHistory';
import { sanitizeRepertoireEntry, type RepertoireEntry } from './repertoire';

export interface Backup {
  accounts: PlayerAccount[];
  bots: SavedBot[];
  presets: ScoutPreset[];
  settings: AppSettings | null;
  /** Older backups do not have the three lists below. */
  activeGames: ActiveGame[];
  historyGames: HistoryGame[];
  repertoire: RepertoireEntry[];
}

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose => !!value && typeof value === 'object' && !Array.isArray(value);
const list = (value: unknown): Loose[] => (Array.isArray(value) ? value.filter(isObject) : []);
const HEX = /^#[0-9a-f]{6}$/i;

/** Keep only values the app understands, so an edited file cannot break the interface. */
export function sanitizeSettings(raw: unknown): AppSettings {
  const r = isObject(raw) ? raw : {};
  const d = DEFAULT_SETTINGS;
  const oneOf = <T,>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);
  const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
  const hex = (value: unknown, fallback: string) => (typeof value === 'string' && HEX.test(value) ? value : fallback);
  return {
    theme: oneOf(r.theme, ['system', 'light', 'dark'] as const, d.theme),
    showEval: flag(r.showEval, d.showEval),
    pieceTheme: oneOf(r.pieceTheme, ['neo', 'classic', 'flat', 'ocean', 'royal'] as const, d.pieceTheme),
    lightSquare: hex(r.lightSquare, d.lightSquare),
    darkSquare: hex(r.darkSquare, d.darkSquare),
    sound: flag(r.sound, d.sound),
    animations: flag(r.animations, d.animations),
    coordinates: flag(r.coordinates, d.coordinates),
    autoAnalyze: flag(r.autoAnalyze, d.autoAnalyze),
    analysisDepth: oneOf(r.analysisDepth, [8, 10, 12] as const, d.analysisDepth),
    defaultDifficulty: oneOf(r.defaultDifficulty, DIFFICULTIES, d.defaultDifficulty),
    botThink: oneOf(r.botThink, ['realistic', 'quick'] as const, d.botThink),
  };
}

export function serializeBackup(data: Backup, now = new Date()): string {
  return JSON.stringify({ app: 'ChessBlend', version: 1, exportedAt: now.toISOString(), ...data });
}

/** Read a backup file. Throws a readable error when the file is something else. */
export function parseBackup(text: string, now = Date.now()): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('That file is not a ChessBlend backup.');
  }
  if (!isObject(raw) || !Array.isArray(raw.accounts)) throw new Error('That file is not a ChessBlend backup.');
  const accounts = list(raw.accounts)
    .filter((a) => typeof a.id === 'string' && typeof a.displayName === 'string')
    .map((a) => {
      const account = a as unknown as PlayerAccount;
      const games = list(a.games).filter((g) => typeof g.id === 'string' && Array.isArray(g.moves)) as unknown as PlayerAccount['games'];
      return {
        ...account,
        counts: { imported: games.length, skipped: 0, duplicates: 0, variantsSkipped: 0, ...(isObject(a.counts) ? a.counts : {}) },
        games: games.map((g) => ({ ...g, accountId: account.id, recordId: g.recordId || `${account.id}::${g.id}`, importedAt: g.importedAt || now })),
      };
    });
  return {
    accounts,
    bots: list(raw.bots).filter((b) => typeof b.id === 'string' && typeof b.name === 'string' && isObject(b.config)) as unknown as SavedBot[],
    presets: list(raw.presets).filter((p) => typeof p.id === 'string' && typeof p.name === 'string' && isObject(p.filter) && Array.isArray(p.filter.timeClasses)) as unknown as ScoutPreset[],
    activeGames: list(raw.activeGames).flatMap((g) => sanitizeActiveGame(g) ?? []),
    historyGames: list(raw.historyGames).flatMap((g) => sanitizeHistoryGame(g) ?? []),
    repertoire: list(raw.repertoire).flatMap((e) => sanitizeRepertoireEntry(e) ?? []),
    settings: isObject(raw.settings) ? sanitizeSettings(raw.settings) : null,
  };
}
