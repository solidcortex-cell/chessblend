import { Chess } from 'chess.js';
import type { BlendBook, BookPosition } from './blend';
import { normalizeFenKey } from './chess';
import type { LegendBot } from '../data/legends';

const bookCache = new Map<string, BlendBook>();

/**
 * Build a small opening book from a legend's signature lines.
 * Every move of every line is added at the position where it is played, so
 * the bot follows the line while the game stays inside it. Lines are SAN from
 * the standard starting position; illegal moves are skipped.
 */
export function buildLegendBook(legend: LegendBot): BlendBook {
  const cached = bookCache.get(legend.id);
  if (cached) return cached;
  const positions: Record<string, BookPosition> = {};
  let sampleLines = 0;
  for (const rawLine of legend.lines) {
    const moves = rawLine.trim().split(/\s+/).filter(Boolean);
    if (!moves.length) continue;
    const chess = new Chess();
    let complete = true;
    for (const san of moves) {
      const key = normalizeFenKey(chess.fen());
      let move;
      try {
        move = chess.move(san);
      } catch {
        complete = false;
        break;
      }
      const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
      const entry = positions[key] ?? (positions[key] = { total: 0, moves: {} });
      entry.total += 1;
      entry.moves[uci] = (entry.moves[uci] ?? 0) + 1;
    }
    if (complete) sampleLines++;
  }
  const book: BlendBook = {
    positions,
    thinkMedians: { opening: null, middlegame: null, endgame: null },
    sampleGames: sampleLines,
    positionsCount: Object.keys(positions).length,
  };
  bookCache.set(legend.id, book);
  return book;
}

/** First legal moves of a legend's book at the starting position (for tests and UI). */
export function legendBookCoverage(legend: LegendBot): number {
  return buildLegendBook(legend).positionsCount;
}
