import { Chess } from 'chess.js';
import type { HistoricalGame } from '../data/historicalGames';
import { moveToUci } from './chess';

/** Convert a historical game from SAN to UCI moves for the analysis board. Throws on an illegal score. */
export function historicalGameUcis(game: HistoricalGame): string[] {
  const chess = new Chess();
  return game.moves.map((san) => moveToUci(chess.move(san)));
}
