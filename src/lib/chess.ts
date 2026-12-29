import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color, GameResult, Termination, TimeClass } from '../types';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function interpolate(x: number, xs: number[], ys: number[]): number {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  for (let i = 0; i < xs.length - 1; i++) {
    if (x <= xs[i + 1]) {
      const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
      return ys[i] + t * (ys[i + 1] - ys[i]);
    }
  }
  return ys[ys.length - 1];
}

export function normalizeFenKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export function uciToMove(uci: string): { from: Square; to: Square; promotion?: 'q' | 'r' | 'b' | 'n' } {
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
  };
}

export function moveToUci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

export function hashString(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function slugId(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface ReplayResult {
  moves: Move[];
  positions: string[];
  ucis: string[];
  finalFen: string;
  startFen: string;
}

/** Replay SAN moves and capture every position and verbose move. */
export function replayMoves(movesSan: string[], startFen?: string): ReplayResult {
  const chess = new Chess(startFen || undefined);
  const start = chess.fen();
  const positions: string[] = [start];
  const moves: Move[] = [];
  const ucis: string[] = [];
  for (const san of movesSan) {
    const move = chess.move(san);
    moves.push(move);
    ucis.push(moveToUci(move));
    positions.push(chess.fen());
  }
  return { moves, positions, ucis, finalFen: chess.fen(), startFen: start };
}

/** Convert Lichess-style UCI moves into SAN while validating them. */
export function replayUcisToSan(
  ucis: string[],
  startFen?: string,
): { san: string[]; ucis: string[]; finalFen: string; startFen: string } {
  const chess = new Chess(startFen || undefined);
  const start = chess.fen();
  const san: string[] = [];
  const validUcis: string[] = [];
  for (const uci of ucis) {
    const move = chess.move(uciToMove(uci));
    san.push(move.san);
    validUcis.push(moveToUci(move));
  }
  return { san, ucis: validUcis, finalFen: chess.fen(), startFen: start };
}

/** Replay UCI moves and capture positions (used by the bot and game viewer). */
export function replayUcis(ucis: string[], startFen?: string): { positions: string[]; finalFen: string } {
  const chess = new Chess(startFen || undefined);
  const positions = [chess.fen()];
  for (const uci of ucis) {
    chess.move(uciToMove(uci));
    positions.push(chess.fen());
  }
  return { positions, finalFen: chess.fen() };
}

export function parseClock(text: string): number | null {
  const raw = text.trim();
  const parts = raw.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export function parseTimeControl(raw: string | undefined | null): {
  initial: number | null;
  increment: number;
  timeClass: TimeClass;
  label: string;
} {
  const value = (raw ?? '').trim();
  // Correspondence: "1/259200" (moves per period, period in seconds)
  const daily = /^(\d+)\s*\/\s*(\d+)$/.exec(value);
  if (daily) {
    const period = Number(daily[2]);
    if (period >= 86400) {
      return { initial: period, increment: 0, timeClass: 'correspondence', label: `${daily[1]}/${Math.round(period / 86400)}d` };
    }
    const moves = Math.max(1, Number(daily[1]));
    const initial = period / moves;
    return { initial, increment: 0, timeClass: timeClassFromSeconds(initial, 0), label: value };
  }
  const parts = value.split('+');
  const initial = Number.parseFloat(parts[0]);
  const increment = parts.length > 1 ? Number.parseFloat(parts[1]) || 0 : 0;
  if (!Number.isFinite(initial) || initial <= 0) {
    return { initial: null, increment: 0, timeClass: 'other', label: value || 'Unknown' };
  }
  const tc = timeClassFromSeconds(initial, increment);
  return { initial, increment, timeClass: tc, label: `${initial}${increment ? `+${increment}` : ''}` };
}

export function timeClassFromSeconds(initial: number, increment = 0): TimeClass {
  if (initial >= 86400) return 'correspondence';
  const effective = initial + 40 * increment;
  if (effective < 180) return 'bullet';
  if (effective < 600) return 'blitz';
  if (effective < 1800) return 'rapid';
  return 'classical';
}

export function normalizeTimeClass(value: string | undefined | null): TimeClass | null {
  const v = (value ?? '').toLowerCase();
  if (v === 'bullet') return 'bullet';
  if (v === 'blitz') return 'blitz';
  if (v === 'rapid') return 'rapid';
  if (v === 'classical') return 'classical';
  if (v === 'correspondence' || v === 'daily') return 'correspondence';
  if (v === 'other' || v === 'standard' || v === 'chess') return 'other';
  return null;
}

export function formatClock(seconds: number | null, showTenths = false): string {
  if (seconds === null || seconds === undefined) return '∞';
  const safe = Math.max(0, seconds);
  if (safe >= 3600) {
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    return `${h}:${String(m).padStart(2, '0')}:${String(Math.floor(safe % 60)).padStart(2, '0')}`;
  }
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  if (showTenths && safe < 20) {
    return `${m}:${s.toFixed(1).padStart(4, '0')}`;
  }
  return `${m}:${String(Math.floor(s)).padStart(2, '0')}`;
}

export function formatDate(timestamp: number, withTime = false): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  const base = d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  if (!withTime) return base;
  return `${base}, ${d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
}

export function formatPct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export function formatSigned(value: number, digits = 0): string {
  const s = value >= 0 ? '+' : '−';
  return `${s}${Math.abs(value).toFixed(digits)}`;
}

export function formatEval(cp: number): string {
  if (cp >= 9000) return `M${Math.max(1, Math.round((10000 - cp) / 10))}`;
  if (cp <= -9000) return `−M${Math.max(1, Math.round((10000 + cp) / 10))}`;
  const pawns = cp / 100;
  return `${pawns > 0 ? '+' : pawns < 0 ? '−' : ''}${Math.abs(pawns).toFixed(2)}`;
}

export function resultForColor(winner: 'white' | 'black' | 'draw' | Color | null | undefined, color: Color): GameResult {
  if (winner === null || winner === undefined || winner === 'draw') return 'draw';
  const winnerColor: Color = winner === 'white' ? 'w' : winner === 'black' ? 'b' : winner;
  return winnerColor === color ? 'win' : 'loss';
}

export function scoreOf(result: GameResult): number {
  return result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
}

/** 1..10 material balance from White's point of view. */
export function materialBalance(fen: string): number {
  const placement = fen.split(' ')[0];
  let balance = 0;
  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (!(lower in PIECE_VALUES)) continue;
    const value = PIECE_VALUES[lower as PieceSymbol];
    balance += ch === lower ? -value : value;
  }
  return balance;
}

/** Non-pawn, non-king material for one side. */
export function nonPawnMaterialForColor(fen: string, color: Color): number {
  const board = fen.split(' ')[0];
  const chars = color === 'w' ? /[NBRQ]/g : /[nbrq]/g;
  let total = 0;
  for (const ch of board.match(chars) ?? []) total += PIECE_VALUES[ch.toLowerCase() as PieceSymbol];
  return total;
}

export function totalNonPawnMaterial(fen: string): number {
  return nonPawnMaterialForColor(fen, 'w') + nonPawnMaterialForColor(fen, 'b');
}

export function phaseForPly(fen: string, ply: number): 'opening' | 'middlegame' | 'endgame' {
  if (ply >= 24 && totalNonPawnMaterial(fen) <= 13) return 'endgame';
  if (ply < 20 && totalNonPawnMaterial(fen) >= 26) return 'opening';
  return 'middlegame';
}

/**
 * Static exchange evaluation: the most material the side to move can win by
 * starting a capture sequence on `target`, assuming both sides play greedily.
 * Used to verify sacrifices without a hand-waved "hangs a piece" heuristic.
 */
export function seeGain(fenAfter: string, target: Square): number {
  const memo = new Map<string, number>();
  const recurse = (fen: string, square: Square, depth: number): number => {
    if (depth >= 7) return 0;
    const key = `${fen}|${square}`;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    let chess: Chess;
    try {
      chess = new Chess(fen);
    } catch {
      return 0;
    }
    const captures = chess
      .moves({ verbose: true })
      .filter((m) => m.to === square && m.captured)
      .sort((a, b) => PIECE_VALUES[a.piece] - PIECE_VALUES[b.piece]);
    let best = 0;
    for (const candidate of captures) {
      const victim = chess.get(candidate.to);
      if (!victim) continue;
      const gainIfRecaptured = recurseAfterCapture(chess, candidate, square, depth, memo);
      best = Math.max(best, PIECE_VALUES[victim.type] - gainIfRecaptured);
    }
    memo.set(key, best);
    return best;
  };
  return recurse(fenAfter, target, 0);
}

function recurseAfterCapture(
  chess: Chess,
  candidate: Move,
  square: Square,
  depth: number,
  memo: Map<string, number>,
): number {
  // chess.js mutates the instance; replay from its FEN on a fresh board.
  const next = new Chess(chess.fen());
  const promotion = candidate.promotion ? 'q' : undefined;
  try {
    next.move({ from: candidate.from, to: candidate.to, promotion });
  } catch {
    return 0;
  }
  return seeGainMemo(next.fen(), square, depth + 1, memo);
}

function seeGainMemo(fen: string, target: Square, depth: number, memo: Map<string, number>): number {
  if (depth >= 7) return 0;
  const key = `${fen}|${target}`;
  const cached = memo.get(key);
  if (cached !== undefined) return cached;
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return 0;
  }
  const captures = chess
    .moves({ verbose: true })
    .filter((m) => m.to === target && m.captured)
    .sort((a, b) => PIECE_VALUES[a.piece] - PIECE_VALUES[b.piece]);
  let best = 0;
  for (const candidate of captures) {
    const victim = chess.get(candidate.to);
    if (!victim) continue;
    const next = new Chess(fen);
    try {
      next.move({ from: candidate.from, to: candidate.to, promotion: candidate.promotion ? 'q' : undefined });
    } catch {
      continue;
    }
    const gain = PIECE_VALUES[victim.type] - seeGainMemo(next.fen(), target, depth + 1, memo);
    if (gain > best) best = gain;
  }
  memo.set(key, best);
  return best;
}

/** Game over state for an ongoing chess.js game. */
export function describeGameOver(chess: Chess): { over: boolean; result: 'win' | 'loss' | 'draw' | null; reason: string; termination: Termination } {
  if (!chess.isGameOver()) return { over: false, result: null, reason: '', termination: 'other' };
  if (chess.isCheckmate()) {
    const loser = chess.turn();
    return { over: true, result: loser === 'w' ? 'loss' : 'win', reason: 'Checkmate', termination: 'checkmate' };
  }
  let reason = 'Draw';
  if (chess.isStalemate()) reason = 'Stalemate';
  else if (chess.isInsufficientMaterial()) reason = 'Insufficient material';
  else if (chess.isThreefoldRepetition()) reason = 'Threefold repetition';
  else if (chess.isDrawByFiftyMoves()) reason = 'Fifty-move rule';
  return { over: true, result: 'draw', reason, termination: 'draw' };
}

export function kingSquare(fen: string, color: Color): Square | null {
  try {
    const chess = new Chess(fen);
    const king = chess.findPiece({ type: 'k', color });
    return king[0] ?? null;
  } catch {
    return null;
  }
}

export function squareColor(square: string): 'light' | 'dark' {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return (file + rank) % 2 === 0 ? 'dark' : 'light';
}

export function boardCoordinates(square: string, orientation: Color): { file: number; rank: number } {
  const f = square.charCodeAt(0) - 97;
  const r = Number(square[1]) - 1;
  return orientation === 'w' ? { file: f, rank: 7 - r } : { file: 7 - f, rank: r };
}

export function weightedMean(values: { value: number; weight: number }[]): number | null {
  let sum = 0;
  let weight = 0;
  for (const v of values) {
    if (!Number.isFinite(v.value) || !(v.weight > 0)) continue;
    sum += v.value * v.weight;
    weight += v.weight;
  }
  return weight > 0 ? sum / weight : null;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function weightedMedian(values: { value: number; weight: number }[]): number | null {
  const usable = values.filter((v) => Number.isFinite(v.value) && v.weight > 0).sort((a, b) => a.value - b.value);
  if (!usable.length) return null;
  const total = usable.reduce((sum, v) => sum + v.weight, 0);
  let acc = 0;
  for (const v of usable) {
    acc += v.weight;
    if (acc >= total / 2) return v.value;
  }
  return usable[usable.length - 1].value;
}
