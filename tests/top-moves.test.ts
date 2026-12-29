import { describe, expect, it } from 'vitest';
import { buildHint, buildTopMoves } from '../src/lib/topMoves';
import type { StockfishLine } from '../src/lib/engine';

function line(multipv: number, cp: number, pv: string[], mate: number | null = null): StockfishLine {
  return { multipv, depth: 12, cp, mate, pv };
}

describe('top recommended moves', () => {
  it('returns three moves in SAN with White-view evaluations and continuations', () => {
    const moves = buildTopMoves('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [
      line(1, 35, ['e2e4', 'e7e5', 'g1f3']),
      line(2, 20, ['d2d4', 'd7d5', 'c2c4']),
      line(3, -5, ['g1f3', 'g8f6', 'c2c4']),
    ]);
    expect(moves).toHaveLength(3);
    expect(moves.map((m) => m.san)).toEqual(['e4', 'd4', 'Nf3']);
    expect(moves.map((m) => m.evalLabel)).toEqual(['+0.35', '+0.20', '−0.05']);
    expect(moves[0].continuation).toEqual(['e5', 'Nf3']);
    expect(moves[0].pvSan).toEqual(['e4', 'e5', 'Nf3']);
    expect(moves.map((m) => m.rank)).toEqual([1, 2, 3]);
  });

  it('flips Black-to-move scores to White view, matching the eval bar', () => {
    const moves = buildTopMoves('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', [
      line(1, 40, ['c7c5']),
      line(2, -15, ['e7e5']),
    ]);
    expect(moves.map((m) => m.san)).toEqual(['c5', 'e5']);
    expect(moves.map((m) => m.evalLabel)).toEqual(['−0.40', '+0.15']);
  });

  it('keeps mate scores from the correct point of view and skips illegal tails', () => {
    const white = buildTopMoves('6k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1', [
      line(1, 9980, ['g1f1', 'e9e9'], 2),
    ]);
    expect(white[0].evalLabel).toBe('M2');
    expect(white[0].continuation).toEqual([]);

    const black = buildTopMoves('6k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1', [
      line(1, 9970, ['g8f8'], 3),
    ]);
    expect(black[0].evalLabel).toBe('−M3');
  });
});

describe('hint piece', () => {
  it('maps an engine move to the piece and square to highlight', () => {
    expect(buildHint('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'g1f3')).toEqual({
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      from: 'g1',
      to: 'f3',
      san: 'Nf3',
      uci: 'g1f3',
      piece: 'knight',
    });
  });

  it('handles promotions and rejects illegal or empty engine moves', () => {
    const hint = buildHint('k7/4P3/8/8/8/8/8/4K3 w - - 0 1', 'e7e8q');
    expect(hint).toMatchObject({ from: 'e7', to: 'e8', piece: 'pawn', uci: 'e7e8q' });
    expect(hint?.san).toContain('=Q');
    expect(buildHint('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e5')).toBeNull();
    expect(buildHint('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', '(none)')).toBeNull();
  });
});
