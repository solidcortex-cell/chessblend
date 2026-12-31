import { Chess } from 'chess.js';
import type { MoveAssessment, PlayerAccount, StoredGame } from '../types';
import { normalizeFenKey, replayMoves, uciToMove } from './chess';
import type { TrainerPuzzle } from './puzzleTrainer';

/** Minimum eval drop for a normal mistake/blunder to become a drill. */
export const MISTAKE_CPL_THRESHOLD = 150;
/** A missed win needs a smaller drop if the player was clearly winning. */
export const MISSED_WIN_CPL_THRESHOLD = 100;
/** Do not build drills from positions where the player was already losing. */
export const MIN_EVAL_BEFORE = -100;

export const MAX_MISTAKE_DRILLS = 24;

function plainMove(uci: string | undefined | null): uci is string {
  return typeof uci === 'string' && /^[a-h][1-8][a-h][1-8]$/.test(uci);
}

function legalSan(fen: string, uci: string): string | null {
  try {
    const chess = new Chess(fen);
    const move = chess.move(uciToMove(uci));
    return move ? move.san : null;
  } catch {
    return null;
  }
}

function moveLabel(plyIndex: number, san: string): string {
  const ply = plyIndex + 1;
  if (ply % 2 === 1) return `${(ply + 1) / 2}. ${san}`;
  return `${ply / 2}... ${san}`;
}

function isEligibleMistake(a: MoveAssessment): { ok: boolean; missedWin: boolean } {
  const missedWin = a.evalBefore >= 150 && a.evalAfter <= 50 && a.cpl >= MISSED_WIN_CPL_THRESHOLD;
  const clearError = (a.cls === 'blunder' || a.cls === 'mistake') && a.cpl >= MISTAKE_CPL_THRESHOLD;
  return { ok: a.evalBefore >= MIN_EVAL_BEFORE && (clearError || missedWin), missedWin };
}

interface Candidate {
  puzzle: TrainerPuzzle;
  score: number;
  date: number;
  fenKey: string;
}

function drillsFromGame(account: PlayerAccount, game: StoredGame): Candidate[] {
  const analysis = game.analysis;
  if (!analysis) return [];
  let replay: ReturnType<typeof replayMoves>;
  try {
    replay = replayMoves(game.moves, game.startFen);
  } catch {
    return [];
  }
  const assessments = analysis.assessments[game.playerColor] ?? [];
  const out: Candidate[] = [];
  for (const a of assessments) {
    const { ok, missedWin } = isEligibleMistake(a);
    if (!ok) continue;
    const fen = replay.positions[a.ply];
    if (!fen) continue;
    const best = analysis.bestMoves?.[a.ply] || analysis.topMoves?.[a.ply]?.[0] || '';
    // The trainer board currently sends from/to without a promotion choice,
    // so skip promotion answers instead of guessing the piece.
    if (!plainMove(best)) continue;
    const bestSan = legalSan(fen, best);
    if (!bestSan) continue;
    const accepted: string[] = [];
    for (const candidate of [best, ...(analysis.topMoves?.[a.ply] ?? [])]) {
      if (!plainMove(candidate) || accepted.includes(candidate)) continue;
      if (accepted.length >= 4) break;
      if (legalSan(fen, candidate)) accepted.push(candidate);
    }
    if (!accepted.includes(best)) continue;
    const puzzle: TrainerPuzzle = {
      id: `mistake:${account.id}:${game.recordId}:${a.ply}`,
      tier: null,
      rating: game.playerRating ?? null,
      fen,
      solution: [best],
      san: [bestSan],
      accepted,
      themes: ['personal', a.cls, ...(missedWin ? ['missedWin'] : [])],
      source: 'personal',
      sourceUrl: game.url ?? null,
      pgnUrl: null,
      side: game.playerColor,
      context: `${game.opponent || 'Unknown'} · ${moveLabel(a.ply, a.san)}${game.opening ? ` · ${game.opening}` : ''}`,
      personal: {
        accountId: account.id,
        accountName: account.displayName,
        gameId: game.recordId,
        opponent: game.opponent || 'Unknown',
        moveLabel: moveLabel(a.ply, a.san),
        playedSan: a.san,
        cpl: a.cpl,
        cls: a.cls,
        evalBefore: a.evalBefore,
        opening: game.opening ?? null,
        date: game.date,
        url: game.url ?? null,
        missedWin,
      },
    };
    out.push({ puzzle, score: a.cpl + (missedWin ? 80 : 0), date: game.date || 0, fenKey: normalizeFenKey(fen) });
  }
  return out;
}

/**
 * Turn stored, engine-analyzed player games into one-move "find the best move"
 * drills. Uses only the existing Stockfish analysis: candidates are legal best
 * moves for positions before a mistake, blunder or missed win.
 */
export function buildMistakeDrills(accounts: PlayerAccount[], limit = MAX_MISTAKE_DRILLS): TrainerPuzzle[] {
  const candidates: Candidate[] = [];
  for (const account of accounts) {
    const games = [...account.games].sort((a, b) => (b.date || 0) - (a.date || 0));
    for (const game of games) {
      if (!game.analysis) continue;
      candidates.push(...drillsFromGame(account, game));
    }
  }
  candidates.sort((a, b) => b.score - a.score || b.date - a.date || a.puzzle.id.localeCompare(b.puzzle.id));
  const seen = new Set<string>();
  const result: TrainerPuzzle[] = [];
  for (const candidate of candidates) {
    if (seen.has(candidate.fenKey)) continue;
    seen.add(candidate.fenKey);
    result.push(candidate.puzzle);
    if (result.length >= limit) break;
  }
  return result;
}

export function analyzedGameCount(accounts: PlayerAccount[]): number {
  return accounts.reduce((total, account) => total + account.games.filter((g) => g.analysis).length, 0);
}
