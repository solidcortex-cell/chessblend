import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { HISTORICAL_GAMES } from '../src/data/historicalGames';
import { historicalGameUcis } from '../src/lib/historical';

describe('historical games', () => {
  it('contains the seven requested famous games', () => {
    expect(HISTORICAL_GAMES).toHaveLength(7);
    const ids = HISTORICAL_GAMES.map((g) => g.id);
    expect(new Set(ids).size).toBe(7);
    expect(ids).toEqual([
      'tal-koblents-1961',
      'gold-coins-1912',
      'opera-game-1858',
      'fatal-attraction-1912',
      'nezhmetdinov-chernikov-1962',
      'steinitz-bardeleben-1895',
      'game-of-the-century-1956',
    ]);
    for (const game of HISTORICAL_GAMES) {
      expect(game.title.length).toBeGreaterThan(3);
      expect(game.white.length).toBeGreaterThan(2);
      expect(game.black.length).toBeGreaterThan(2);
      expect(game.note.length).toBeGreaterThan(10);
      expect(game.keyMove.length).toBeGreaterThan(2);
      expect(game.moves.length).toBeGreaterThan(20);
    }
  });

  it('replays every game legally with chess.js and converts it to UCI moves', () => {
    for (const game of HISTORICAL_GAMES) {
      const chess = new Chess();
      const ucis = historicalGameUcis(game);
      expect(ucis).toHaveLength(game.moves.length);
      for (const move of game.moves) chess.move(move);
      expect(chess.history().length).toBe(game.moves.length);
      for (const uci of ucis) expect(uci).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
    }
  });

  it('uses the right final result for each game', () => {
    const byId = Object.fromEntries(HISTORICAL_GAMES.map((g) => [g.id, g]));
    expect(byId['tal-koblents-1961'].result).toBe('1-0');
    expect(byId['gold-coins-1912'].result).toBe('0-1');
    expect(byId['opera-game-1858'].result).toBe('1-0');
    expect(byId['fatal-attraction-1912'].result).toBe('1-0');
    expect(byId['nezhmetdinov-chernikov-1962'].result).toBe('1-0');
    expect(byId['steinitz-bardeleben-1895'].result).toBe('1-0');
    expect(byId['game-of-the-century-1956'].result).toBe('0-1');
  });

  it('ends the Opera Game and the Game of the Century with checkmate', () => {
    for (const id of ['opera-game-1858', 'game-of-the-century-1956', 'fatal-attraction-1912']) {
      const game = HISTORICAL_GAMES.find((g) => g.id === id)!;
      const chess = new Chess();
      for (const move of game.moves) chess.move(move);
      expect(chess.isCheckmate()).toBe(true);
    }
  });
});
