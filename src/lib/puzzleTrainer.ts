import { Chess } from 'chess.js';
import rawPool from '../data/puzzlePool.json';
import type { Color, MoveClass } from '../types';
import { replayUcisToSan, uciToMove } from './chess';
import { CHESS_PRINCIPLE_LABEL, principleForMove } from './explain';

export type PuzzleTier = 'beginner' | 'hard' | 'grandmaster';
export type PuzzleSource = 'open-pgn' | 'lichess-daily' | 'personal' | 'breakthrough';

export interface PersonalPuzzleInfo {
  accountId: string;
  accountName: string;
  gameId: string;
  opponent: string;
  moveLabel: string;
  playedSan: string;
  cpl: number;
  cls: MoveClass;
  evalBefore: number;
  opening: string | null;
  date: number;
  url: string | null;
  missedWin: boolean;
}

export interface BreakthroughInfo {
  kind: 'stalemate' | 'slippage';
  /** Short pattern labels such as "Low move quality", "Long think", "Win to draw". */
  patterns: string[];
  /** Brief explanation of why this position matters for improvement. */
  explanation: string;
  accountName: string;
  opponent: string;
  moveLabel: string;
  playedSan: string;
  cpl: number;
  evalBefore: number;
  evalAfter: number;
  /** Times the mistake pattern occurred at this position. */
  frequency: number;
  /** Severity in pawns: centipawn loss or evaluation drop. */
  severity: number;
}

export interface TrainerPuzzle {
  id: string;
  /** Null for personal and breakthrough puzzles; the daily queue always uses one of the three tiers. */
  tier: PuzzleTier | null;
  rating: number | null;
  /** Position to solve. The side to move is always the solver. */
  fen: string;
  /** UCI line starting with the solver's move. Personal drills have one move. */
  solution: string[];
  /** SAN for the same line. */
  san: string[];
  /** Accepted first moves for personal drills. Daily puzzles use `solution[0]`. */
  accepted?: string[];
  themes: string[];
  source: PuzzleSource;
  sourceUrl: string | null;
  pgnUrl: string | null;
  side: Color;
  context?: string;
  personal?: PersonalPuzzleInfo;
  breakthrough?: BreakthroughInfo;
}

export const PUZZLE_TIERS: PuzzleTier[] = ['beginner', 'hard', 'grandmaster'];
export const DAILY_TIER_COUNT = 3;

export const TIER_META: Record<PuzzleTier, { label: string; hint: string }> = {
  beginner: { label: 'Beginner', hint: 'One or two clear ideas · under 1200' },
  hard: { label: 'Hard', hint: 'Deeper calculation · 1700–2399' },
  grandmaster: { label: 'Grandmaster', hint: 'Sharp top-level tactics · 2400+' },
};

interface PoolPuzzle {
  id: string;
  tier: PuzzleTier;
  rating: number;
  fen: string;
  solution: string[];
  san: string[];
  themes: string[];
  gameUrl?: string | null;
  pgnUrl?: string | null;
  pgn?: string;
}

const poolData = rawPool as unknown as Record<PuzzleTier, PoolPuzzle[]>;

function sideFromFen(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

function poolPuzzle(raw: PoolPuzzle): TrainerPuzzle {
  return {
    id: `open-${raw.id}`,
    tier: raw.tier,
    rating: raw.rating,
    fen: raw.fen,
    solution: raw.solution,
    san: raw.san,
    themes: raw.themes,
    source: 'open-pgn',
    sourceUrl: raw.gameUrl ?? null,
    pgnUrl: raw.pgnUrl ?? null,
    side: sideFromFen(raw.fen),
  };
}

const POOLS: Record<PuzzleTier, TrainerPuzzle[]> = {
  beginner: (poolData.beginner ?? []).map(poolPuzzle),
  hard: (poolData.hard ?? []).map(poolPuzzle),
  grandmaster: (poolData.grandmaster ?? []).map(poolPuzzle),
};

/** Check that a UCI line is legal from the puzzle FEN. */
export function isLegalSolution(fen: string, solution: string[]): boolean {
  if (!solution.length) return false;
  try {
    const chess = new Chess(fen);
    for (const uci of solution) {
      if (typeof uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false;
      const move = chess.move(uciToMove(uci));
      if (!move) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Map a rating to the tier bands shown on the homepage. Ratings between 1200
 * and 1699 do not fit any tier and are rejected for live injection.
 */
export function tierForRating(rating: number): PuzzleTier | null {
  if (rating < 1200) return 'beginner';
  if (rating >= 2400) return 'grandmaster';
  if (rating >= 1700) return 'hard';
  return null;
}

/** UTC calendar day, used as the daily seed and cache key. */
export function utcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Deterministic 3/3/3 daily queue. The day number shifts the start index in
 * each pool and the three offsets are uneven, so each tier rotates through all
 * 120 bundled puzzles before a set repeats (not every 20 days).
 */
export function buildDailyQueue(dateKey: string, liveDaily?: TrainerPuzzle | null): TrainerPuzzle[] {
  const parsed = Date.parse(`${dateKey}T00:00:00Z`);
  const day = Number.isFinite(parsed) ? Math.floor(parsed / 86_400_000) : 0;
  const queue: TrainerPuzzle[] = [];
  PUZZLE_TIERS.forEach((tier, tierIndex) => {
    const pool = POOLS[tier];
    if (!pool.length) return;
    const count = Math.min(DAILY_TIER_COUNT, pool.length);
    const offsets =
      pool.length >= count * 3
        ? [0, Math.floor(pool.length * 0.29), Math.floor(pool.length * 0.61)]
        : [0, 1, 2];
    const start = (((day + tierIndex * 31) % pool.length) + pool.length) % pool.length;
    for (let i = 0; i < count; i++) {
      queue.push(pool[(start + (offsets[i] ?? i)) % pool.length]);
    }
  });
  return withLiveDaily(queue, liveDaily);
}

/**
 * Put the live Lichess daily puzzle into its rating tier, replacing one puzzle
 * in that tier so the queue stays at exactly 3 beginner / 3 hard / 3 GM.
 * Solved puzzles are protected so a late live response never removes progress.
 */
export function withLiveDaily(
  queue: TrainerPuzzle[],
  liveDaily?: TrainerPuzzle | null,
  protectedIds: Iterable<string> = [],
): TrainerPuzzle[] {
  if (!liveDaily || !liveDaily.tier) return queue;
  if (queue.some((p) => p.id === liveDaily.id)) return queue;
  const protect = new Set(protectedIds);
  const next = [...queue];
  let slot = -1;
  for (let i = next.length - 1; i >= 0; i--) {
    if (next[i].tier === liveDaily.tier && !protect.has(next[i].id)) {
      slot = i;
      break;
    }
  }
  if (slot < 0) return queue;
  next[slot] = liveDaily;
  return next;
}

/** Parse the public Lichess /api/puzzle/daily response. Returns null when unusable. */
export function parseLichessDaily(raw: unknown): TrainerPuzzle | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, any>;
  const puzzle = data.puzzle;
  if (!puzzle || typeof puzzle.fen !== 'string' || !Array.isArray(puzzle.solution)) return null;
  const solution = puzzle.solution.filter((m: unknown): m is string => typeof m === 'string');
  if (solution.length !== puzzle.solution.length || !solution.length) return null;
  if (solution.some((uci: string) => uci.length !== 4) || !isLegalSolution(puzzle.fen, solution)) return null;
  let san: string[];
  try {
    san = replayUcisToSan(solution, puzzle.fen).san;
  } catch {
    return null;
  }
  const rating = typeof puzzle.rating === 'number' && Number.isFinite(puzzle.rating) ? Math.round(puzzle.rating) : 1500;
  const tier = tierForRating(rating);
  if (!tier) return null;
  const themes = Array.isArray(puzzle.themes)
    ? puzzle.themes.filter((t: unknown): t is string => typeof t === 'string').slice(0, 6)
    : [];
  const players = Array.isArray(data.game?.players) ? data.game.players : [];
  const white = players.find((p: any) => p?.color === 'white')?.name ?? 'White';
  const black = players.find((p: any) => p?.color === 'black')?.name ?? 'Black';
  const id = typeof puzzle.id === 'string' && puzzle.id ? puzzle.id : 'daily';
  return {
    id: `lichess-daily-${id}`,
    tier,
    rating,
    fen: puzzle.fen,
    solution,
    san,
    themes,
    source: 'lichess-daily',
    sourceUrl: `https://lichess.org/training/${id}`,
    pgnUrl: null,
    side: sideFromFen(puzzle.fen),
    context: `Lichess daily puzzle · ${white} vs ${black}`,
  };
}

/** Fetch today's public Lichess puzzle. Never throws; the bundled queue is the fallback. */
export async function fetchLichessDaily(timeoutMs = 6500): Promise<TrainerPuzzle | null> {
  if (typeof fetch !== 'function') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('https://lichess.org/api/puzzle/daily', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    return parseLichessDaily(await response.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const DAILY_CACHE_KEY = 'chessblend.puzzleTrainer.daily.v1';
export interface DailyQueueCache {
  dateKey: string;
  puzzles: TrainerPuzzle[];
  live: boolean;
  updatedAt: number;
}

function sanitizeCachedPuzzle(raw: unknown): TrainerPuzzle | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, any>;
  if (typeof p.id !== 'string' || typeof p.fen !== 'string' || !Array.isArray(p.solution)) return null;
  const solution = p.solution.filter((m: unknown): m is string => typeof m === 'string');
  if (solution.length !== p.solution.length || !isLegalSolution(p.fen, solution)) return null;
  let san: string[];
  try {
    san = replayUcisToSan(solution, p.fen).san;
  } catch {
    return null;
  }
  const tier: PuzzleTier | null = PUZZLE_TIERS.includes(p.tier) ? p.tier : null;
  const source: PuzzleSource = p.source === 'lichess-daily' ? 'lichess-daily' : 'open-pgn';
  return {
    id: p.id,
    tier,
    rating: typeof p.rating === 'number' && Number.isFinite(p.rating) ? p.rating : null,
    fen: p.fen,
    solution,
    san,
    themes: Array.isArray(p.themes) ? p.themes.filter((t: unknown): t is string => typeof t === 'string').slice(0, 6) : [],
    source,
    sourceUrl: typeof p.sourceUrl === 'string' ? p.sourceUrl : null,
    pgnUrl: typeof p.pgnUrl === 'string' ? p.pgnUrl : null,
    side: sideFromFen(p.fen),
    ...(typeof p.context === 'string' ? { context: p.context } : {}),
  };
}

function isBalancedDailyQueue(puzzles: TrainerPuzzle[]): boolean {
  if (puzzles.length !== PUZZLE_TIERS.length * DAILY_TIER_COUNT) return false;
  return PUZZLE_TIERS.every((tier) => puzzles.filter((p) => p.tier === tier).length === DAILY_TIER_COUNT);
}

/** Read today's cached queue. Stale, invalid or unbalanced caches are ignored. */
export function readDailyCache(dateKey: string): DailyQueueCache | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(DAILY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyQueueCache>;
    if (parsed.dateKey !== dateKey || !Array.isArray(parsed.puzzles)) return null;
    const puzzles = parsed.puzzles.map(sanitizeCachedPuzzle).filter((p): p is TrainerPuzzle => p !== null);
    if (!isBalancedDailyQueue(puzzles)) return null;
    return {
      dateKey,
      puzzles,
      live: parsed.live === true,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function writeDailyCache(cache: DailyQueueCache): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(DAILY_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* storage is optional */
  }
}

export const PROGRESS_KEY = 'chessblend.puzzleTrainer.progress.v1';
export interface PuzzleProgress {
  dateKey: string;
  dailySolved: string[];
  personalSolved: string[];
}

export function emptyProgress(dateKey: string): PuzzleProgress {
  return { dateKey, dailySolved: [], personalSolved: [] };
}

export function readPuzzleProgress(dateKey: string): PuzzleProgress {
  try {
    if (typeof localStorage === 'undefined') return emptyProgress(dateKey);
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return emptyProgress(dateKey);
    const parsed = JSON.parse(raw) as Partial<PuzzleProgress>;
    const personalSolved = Array.isArray(parsed.personalSolved)
      ? parsed.personalSolved.filter((id): id is string => typeof id === 'string').slice(-300)
      : [];
    if (parsed.dateKey !== dateKey) return { dateKey, dailySolved: [], personalSolved };
    const dailySolved = Array.isArray(parsed.dailySolved)
      ? parsed.dailySolved.filter((id): id is string => typeof id === 'string')
      : [];
    return { dateKey, dailySolved, personalSolved };
  } catch {
    return emptyProgress(dateKey);
  }
}

export function writePuzzleProgress(progress: PuzzleProgress): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    /* storage is optional */
  }
}

export function recordPuzzleSolved(progress: PuzzleProgress, puzzle: TrainerPuzzle): PuzzleProgress {
  if (puzzle.source === 'personal' || puzzle.source === 'breakthrough') {
    if (progress.personalSolved.includes(puzzle.id)) return progress;
    return { ...progress, personalSolved: [...progress.personalSolved, puzzle.id].slice(-300) };
  }
  if (progress.dailySolved.includes(puzzle.id)) return progress;
  return { ...progress, dailySolved: [...progress.dailySolved, puzzle.id] };
}

export function themeLabel(theme: string): string {
  const spaced = theme.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([a-zA-Z])(\d)/g, '$1 $2').replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function puzzleTitle(puzzle: TrainerPuzzle): string {
  if (puzzle.breakthrough) return 'Breakthrough Puzzle';
  if (puzzle.personal) return `Your move ${puzzle.personal.moveLabel}`;
  if (puzzle.tier) return `${TIER_META[puzzle.tier].label} puzzle`;
  return 'Chess puzzle';
}

/** Label of the chess principle behind the puzzle's first solution move. */
export function puzzlePrinciple(puzzle: Pick<TrainerPuzzle, 'fen' | 'solution'>): string | null {
  const uci = puzzle.solution[0];
  if (!uci) return null;
  const parts = puzzle.fen.split(' ');
  const fullmove = Math.max(1, Math.trunc(Number(parts[5])) || 1);
  const ply = (fullmove - 1) * 2 + (parts[1] === 'b' ? 2 : 1);
  const key = principleForMove(puzzle.fen, uci, ply);
  return key ? CHESS_PRINCIPLE_LABEL[key] : null;
}
